import React, { useState, useMemo, useRef, useEffect, lazy, Suspense } from 'react';
import Grid5Layout from '../../Layouts/Grid5Layout';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
import Sound from '../../popups/Sound';
import FlipbookSharePopup from '../../popups/FlipbookSharePopup';
import TableOfContentsPopup from '../../popups/TableOfContentsPopup';
import BrandLogo from '../../common/BrandLogo';
import EnquiryButton from '../../common/EnquiryButton';
import { isPdfBook } from '../../Tablet/TabletLayouts/useTabletThumbnailSize';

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
                    height: '506px',
                    transform: `scale(${scale})`,
                    transformOrigin: 'center center',
                    backgroundColor: 'white'
                }}
            />
        </div>
    );
});

const getLayoutColor = (id, defaultColor) => {
    return `var(--${id}, ${defaultColor})`;
};

const getLayoutColorRgba = (id, defaultRgb, defaultOpacity) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), var(--${id}-opacity, ${defaultOpacity}))`;
};

const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
};

const TooltipBtn = ({
    icon,
    iconStrokeWidth,
    label,
    onClick,
    iconClass = 'w-4 h-4',
    isBottomBar = true,
    showTextBelow = false,
    textFont = 'inherit',
    textColor,
    className = '',
    style = {},
    children,
}) => {
    const [showTooltip, setShowTooltip] = useState(false);
    return (
        <div className="relative flex flex-col items-center justify-center">
            <button
                onMouseEnter={() => setShowTooltip(true)}
                onMouseLeave={() => setShowTooltip(false)}
                onTouchStart={() => setShowTooltip(true)}
                onTouchEnd={() => setShowTooltip(false)}
                onClick={(e) => {
                    setShowTooltip(false);
                    if (onClick) onClick(e);
                }}
                className={className}
                style={style}
            >
                {children || <Icon icon={icon} strokeWidth={iconStrokeWidth} className={iconClass} />}
            </button>
            {showTextBelow && label && (
                <span className="text-[7.5px] font-medium leading-none mt-0.5" style={{ fontFamily: textFont, color: textColor }}>
                    {label}
                </span>
            )}
            <AnimatePresence>
                {showTooltip && label && !showTextBelow && (
                    <motion.div
                        initial={{ opacity: 0, y: isBottomBar ? 5 : -5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, transition: { duration: 0.1 } }}
                        className={`absolute ${isBottomBar ? 'bottom-[calc(100%+14px)]' : 'top-[calc(100%+10px)]'} left-1/2 -translate-x-1/2 whitespace-nowrap`}
                        style={{
                            background: 'rgba(15, 15, 18, 0.92)',
                            border: '1px solid rgba(255, 255, 255, 0.15)',
                            color: '#ffffff',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
                            pointerEvents: 'none',
                            zIndex: 9999,
                        }}
                    >
                        {label}
                        <div
                            className={`absolute ${isBottomBar ? 'top-full border-t-[6px]' : 'bottom-full border-b-[6px]'} left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-l-[5px] border-r-[5px]`}
                            style={{ [isBottomBar ? 'borderTopColor' : 'borderBottomColor']: 'rgba(15, 15, 18, 0.92)' }}
                        />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

const MobileLayout5 = (props) => {
    const {
        children,
        settings,
        bookName,
        activeLayout,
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
        offset = 0,
        currentZoom: propCurrentZoom,
        setCurrentZoom: propSetCurrentZoom,
        handleZoomIn: propHandleZoomIn,
        handleZoomOut: propHandleZoomOut,
        resetZoom: propResetZoom,
        maxZoom = 2,
        leadFormSettings,
        onOpenLeadForm,
    } = props;

    const addTextBelowIcons = settings?.toolbar?.addTextBelowIcons ?? false;
    const textFont = settings?.toolbar?.textProperties?.font || 'inherit';

    const showFirstLast = settings?.navigation?.startEndNav !== false && settings?.navigation?.firstLastButtons !== false && settings?.navigation?.firstLastPageButtons !== false;
    const showNextPrev = settings?.navigation?.nextPrevButtons !== false;
    const showPageQuickAccess = settings?.navigation?.pageQuickAccess !== false;
    const isPdfProject = isPdfBook({ currentBook: props.currentBook, settings, pages });
    const showSearch = settings?.interaction?.search !== false && !isPdfProject;
    const showFullscreen = settings?.viewing?.fullScreen !== false;
    const showAutoFlip = settings?.media?.autoFlip !== false;
    const showSound = settings?.media?.backgroundAudio !== false && settings?.media?.audio !== false;

    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');
    const [recommendations, setRecommendations] = useState([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const progressRef = useRef(null);
    const scrollRef = useRef(null);
    const [localZoom, setLocalZoom] = useState(1);
    const currentZoom = propCurrentZoom !== undefined ? propCurrentZoom : localZoom;
    const setCurrentZoom = propSetCurrentZoom || setLocalZoom;
    const effectiveMaxZoom = Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2));

    const isPhysicalMobile = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    const [showNotesSelection, setShowNotesSelection] = useState(false);
    const [tocSearchQuery, setTocSearchQuery] = useState('');

    const [isLandscapeReady, setIsLandscapeReady] = useState(false);
    useEffect(() => {
        if (isLandscape) {
            const timer = setTimeout(() => setIsLandscapeReady(true), 100);
            return () => clearTimeout(timer);
        } else {
            setIsLandscapeReady(false);
        }
    }, [isLandscape]);

    const effectiveIsLandscape = isLandscape && isLandscapeReady;

    const currentProfile = (profileSettings && profileSettings[activeLayout]) ? profileSettings[activeLayout] : profileSettings;
    const profileName = currentProfile?.name || '';
    const profileAbout = currentProfile?.about || '';
    const profileContacts = currentProfile?.contacts || [];

    const handleContactClick = (e, contact) => {
        e.preventDefault();
        e.stopPropagation();
        if (!contact?.value) return;

        const value = contact.value.trim();
        const type = contact.type;
        const lowerValue = value.toLowerCase();

        const isEmail = type === 'email' || (value.includes('@') && !lowerValue.startsWith('http'));
        const isPhone = type === 'phone';

        if (isEmail) {
            if (lowerValue.endsWith('@gmail.com')) {
                window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${value}`, '_blank');
            } else if (lowerValue.endsWith('@outlook.com') || lowerValue.endsWith('@hotmail.com')) {
                window.open(`https://outlook.office.com/mail/deeplink/compose?to=${value}`, '_blank');
            } else {
                window.location.href = `mailto:${value}`;
            }
        } else if (isPhone) {
            window.location.href = `tel:${value}`;
        } else {
            const url = value.startsWith('http') ? value : `https://${value}`;
            window.open(url, '_blank', 'noopener,noreferrer');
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

    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const checkScroll = () => {
        if (scrollRef.current) {
            const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
            setCanScrollLeft(scrollLeft > 0);
            setCanScrollRight(Math.ceil(scrollLeft + clientWidth) < scrollWidth);
        }
    };

    useEffect(() => {
        if (showThumbnailBar) {
            // Small delay to ensure DOM is ready and layout is calculated
            setTimeout(checkScroll, 50);
        }
        window.addEventListener('resize', checkScroll);
        return () => window.removeEventListener('resize', checkScroll);
    }, [spreads, showThumbnailBar]);

    useEffect(() => {
        if (showThumbnailBar && scrollRef.current) {
            const activeElem = scrollRef.current.querySelector('.active-thumbnail');
            if (activeElem) {
                activeElem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }
    }, [currentPage, showThumbnailBar]);

    const progressPercentage = pages.length > 1 ? (currentPage / (pages.length - 1)) * 100 : 0;

    const handleProgressClick = (e) => {
        if (!progressRef.current || pages.length <= 1) return;
        const rect = progressRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const percentage = Math.max(0, Math.min(1, x / rect.width));
        const targetIdx = Math.round(percentage * (pages.length - 1));
        onPageClick(targetIdx);
    };

    const layoutVariables = useMemo(() => {
        return {
            '--toolbar-bg-rgb': activeLayout?.toolbarBgRgb || '87, 92, 156',
            '--toolbar-bg-opacity': activeLayout?.toolbarBgOpacity || '1',
            '--toolbar-text': activeLayout?.toolbarText || '#FFFFFF',
            '--toolbar-icon': activeLayout?.toolbarIcon || '#FFFFFF',
            '--toolbar-icon-hover': activeLayout?.toolbarIconHover || '#E0E0E0',
            '--toolbar-search-bg': activeLayout?.toolbarSearchBg || '#D7D8E8',
            '--toolbar-search-text': activeLayout?.toolbarSearchText || '#575C9C',
            '--toolbar-search-placeholder': activeLayout?.toolbarSearchPlaceholder || '#575C9C',
            '--toolbar-search-icon': activeLayout?.toolbarSearchIcon || '#575C9C',
            '--page-bg': activeLayout?.pageBg || '#DADBE8',
            '--progress-bar-bg': activeLayout?.progressBarBg || '#FFFFFF',
            '--progress-bar-fill': activeLayout?.progressBarFill || '#575C9C',
            '--play-button-bg': activeLayout?.playButtonBg || '#FFFFFF',
            '--play-button-icon': activeLayout?.playButtonIcon || '#575C9C',
            '--play-button-border': activeLayout?.playButtonBorder || '#FFFFFF',
            '--accent-color': '#575C9C',
            '--header-blue': '#1e1e24',
        };
    }, [activeLayout]);

    const renderPopups = () => (
        <div className="absolute inset-0 pointer-events-none z-[2000]">
            <AnimatePresence>
                {/* Table of Contents - Unified for both orientations */}
                {showTOC && !effectiveIsLandscape && (
                    <>
                        <div className="fixed inset-0 z-[150] bg-transparent pointer-events-auto" onClick={() => setShowTOC(false)} />
                        <motion.div
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 10, scale: 0.95 }}
                            className="absolute z-[160] pointer-events-auto bottom-[100px] left-[24px]"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="relative">
                                <div
                                    className="absolute -bottom-[12px] left-[28px] -translate-x-1/2 z-10 pointer-events-none"
                                    style={{ width: '10px', height: '14px' }}
                                >
                                    <svg width="100%" height="100%" viewBox="0 0 10 20" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M0 0L5 20L10 0" fill="#FFFFFF" />
                                        <path d="M0 0L5 20L10 0" fill="rgba(var(--toc-bg-rgb, 255, 255, 255), calc(0.2 + var(--toc-bg-opacity, 1) * 0.8))" />
                                    </svg>
                                </div>

                                {/* Popup Card */}
                                <div
                                    className="rounded-[16px] shadow-[0_8px_30px_rgba(0,0,0,0.12)] w-[180px] flex flex-col relative z-20 overflow-hidden border border-gray-100"
                                    style={{ backgroundColor: '#FFFFFF' }}
                                >
                                    <div
                                        className="absolute inset-0 z-0"
                                        style={{ backgroundColor: 'rgba(var(--toc-bg-rgb, 255, 255, 255), calc(0.2 + var(--toc-bg-opacity, 1) * 0.8))' }}
                                    />
                                    <div className="relative z-10 p-3.5 flex flex-col">
                                        <div className="flex items-center justify-between mb-3 shrink-0">
                                            <h2
                                                className="text-[12px] font-bold tracking-tight"
                                                style={{ color: getLayoutColorRgba('toc-text', '0, 0, 0', 1) }}
                                            >Table of Contents</h2>
                                            <button onClick={() => setShowTOC(false)} className="hover:opacity-70 transition-opacity" style={{ color: getLayoutColorRgba('toc-text', '156, 163, 175', 1) }}>
                                                <Icon icon="lucide:x" className="w-3.5 h-3.5" />
                                            </button>
                                        </div>

                                        {/* Search Bar */}
                                        {settings.tocSettings?.addSearch !== false && (
                                            <div className="mb-3">
                                                <div
                                                    className="flex items-center rounded-lg px-2 py-1.5 border transition-all relative overflow-hidden"
                                                    style={{
                                                        borderColor: getLayoutColor('toc-bg', '#FFFFFF').toLowerCase() === getLayoutColor('toc-text', '#575C9C').toLowerCase()
                                                            ? 'rgba(255,255,255,0.2)'
                                                            : 'rgba(0,0,0,0.08)'
                                                    }}
                                                >
                                                    <div
                                                        className="absolute inset-0 z-0"
                                                        style={{
                                                            backgroundColor: "transparent".toLowerCase() === getLayoutColor('toc-text', '#575C9C').toLowerCase()
                                                                ? getLayoutColor('toc-bg', '#FFFFFF')
                                                                : getLayoutColor('toc-text', '#575C9C'),
                                                            opacity: getLayoutColor('toc-bg', '#FFFFFF').toLowerCase() === getLayoutColor('toc-text', '#575C9C').toLowerCase()
                                                                ? 0.15
                                                                : 0.05
                                                        }}
                                                    />
                                                    <div className="relative z-10 flex items-center w-full">
                                                        <Icon icon="lucide:search" className="w-3 h-3" style={{ color: getLayoutColorRgba('toc-text', '87, 92, 156', 1), opacity: 0.4 }} />
                                                        <input
                                                            type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                                            value={tocSearchQuery}
                                                            onChange={(e) => setTocSearchQuery(e.target.value)}
                                                            placeholder="Search..."
                                                            className="bg-transparent border-0 outline-none focus:ring-0 text-[10px] ml-1.5 w-full placeholder:text-current placeholder:opacity-50"
                                                            style={{ color: getLayoutColorRgba('toc-text', '87, 92, 156', 1) }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        <div className="flex flex-col gap-2 max-h-[35vh] overflow-y-auto pr-1 no-scrollbar text-left">
                                            {(settings?.tocSettings?.content || settings?.toc?.content || []).length > 0 ? (
                                                (settings?.tocSettings?.content || settings?.toc?.content || [])
                                                    .filter(item => {
                                                        if (!tocSearchQuery) return true;
                                                        const matchMain = item.title.toLowerCase().includes(tocSearchQuery.toLowerCase());
                                                        const matchSub = item.subheadings?.some(sub => sub.title.toLowerCase().includes(tocSearchQuery.toLowerCase()));
                                                        return matchMain || matchSub;
                                                    })
                                                    .map((item, idx) => {
                                                        const filteredSubheadings = item.subheadings?.filter(sub =>
                                                            !tocSearchQuery || sub.title.toLowerCase().includes(tocSearchQuery.toLowerCase())
                                                        ) || [];

                                                        return (
                                                            <React.Fragment key={item.id || idx}>
                                                                {/* Main Heading */}
                                                                <div
                                                                    className="flex items-center justify-between group cursor-pointer py-0.5"
                                                                    onClick={() => { onPageClick(item.page - 1); setShowTOC(false); setTocSearchQuery(''); }}
                                                                >
                                                                    <div className="flex items-center gap-1.5 truncate pr-2">
                                                                        {settings.tocSettings?.addSerialNumberToHeading !== false && (
                                                                            <span className="text-[10px] font-bold opacity-50 tabular-nums shrink-0" style={{ color: getLayoutColorRgba('toc-text', '55, 65, 81', 1) }}>{idx + 1}.</span>
                                                                        )}
                                                                        <span
                                                                            className="text-[11px] font-semibold transition-colors truncate"
                                                                            style={{ color: getLayoutColorRgba('toc-text', '55, 65, 81', 1) }}
                                                                        >
                                                                            {item.title}
                                                                        </span>
                                                                    </div>
                                                                    {settings.tocSettings?.addPageNumber !== false && (
                                                                        <span
                                                                            className="text-[10px] font-semibold transition-colors tabular-nums shrink-0"
                                                                            style={{ color: getLayoutColorRgba('toc-text', '55, 65, 81', 1) }}
                                                                        >
                                                                            {String(item.page).padStart(2, '0')}
                                                                        </span>
                                                                    )}
                                                                </div>

                                                                {/* Child Subheadings */}
                                                                {filteredSubheadings.map((sub, sIdx) => (
                                                                    <div
                                                                        key={sub.id || sIdx}
                                                                        className="flex items-center justify-between group cursor-pointer py-0.5"
                                                                        onClick={() => { onPageClick(sub.page - 1); setShowTOC(false); setTocSearchQuery(''); }}
                                                                    >
                                                                        <div className="flex items-center gap-1.5 truncate pr-2 ml-3">
                                                                            {settings.tocSettings?.addSerialNumberToSubheading !== false && (
                                                                                <span className="text-[9px] font-bold opacity-30 tabular-nums shrink-0" style={{ color: getLayoutColorRgba('toc-text', '107, 114, 128', '1') }}>{idx + 1}.{sIdx + 1}</span>
                                                                            )}
                                                                            <span
                                                                                className="text-[10px] font-medium transition-colors truncate"
                                                                                style={{ color: getLayoutColorRgba('toc-text', '107, 114, 128', '0.7') }}
                                                                            >
                                                                                {sub.title}
                                                                            </span>
                                                                        </div>
                                                                        {settings.tocSettings?.addPageNumber !== false && (
                                                                            <span
                                                                                className="text-[9px] font-medium transition-colors tabular-nums shrink-0"
                                                                                style={{ color: getLayoutColorRgba('toc-text', '107, 114, 128', '0.7') }}
                                                                            >
                                                                                {String(sub.page).padStart(2, '0')}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </React.Fragment>
                                                        );
                                                    })
                                            ) : (
                                                <div className="text-center py-4 text-[10px] italic opacity-70" style={{ color: getLayoutColorRgba('toc-text', '156, 163, 175', 1) }}>No content found</div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </>
                )}

                {/* View Bookmark Sidebar */}
                {showViewBookmarkPopup && (
                    <>
                        <div className="fixed inset-0 z-[150] bg-transparent pointer-events-auto" onClick={() => setShowViewBookmarkPopup(false)} />
                        <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.3 }} className={`absolute right-0 z-[170] pointer-events-auto flex flex-col shadow-2xl border-l border-white/10 ${effectiveIsLandscape ? 'w-[22%] top-0 bottom-0' : 'w-[70%] top-0 bottom-0'}`} style={{ backgroundColor: '#FFFFFF' }}>
                            <div className="flex items-center justify-between px-5 py-6 border-b shrink-0" style={{ borderColor: 'rgba(87, 92, 156, 0.1)' }}>
                                <span className="text-[18px] font-bold text-[#575C9C]">Saved Bookmarks</span>
                                <button onClick={() => setShowViewBookmarkPopup(false)} className="p-1 hover:bg-gray-100 rounded-lg transition-colors">
                                    <Icon icon="lucide:x" className="w-[20px] h-[20px] text-[#575C9C]" />
                                </button>
                            </div>
                            <div className="flex-1 overflow-y-auto custom-scrollbar p-5 flex flex-col gap-3">
                                {bookmarks?.length > 0 ? bookmarks.map((bm, idx) => (
                                    <div key={bm.id || idx} className="flex items-center justify-between p-4 bg-gray-50 rounded-xl group hover:bg-[#575C9C]/5 transition-all">
                                        <div className="flex-1 min-w-0 cursor-pointer" onClick={() => { onPageClick(bm.pageIndex); setShowViewBookmarkPopup(false); }}>
                                            <span className="text-[14px] font-bold text-gray-700 block truncate group-hover:text-[#575C9C]">{bm.label || `Page ${bm.pageIndex + 1}`}</span>
                                            <span className="text-[11px] text-gray-400 font-medium">Page {bm.pageIndex + 1}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button onClick={() => onUpdateBookmark?.(bm)} className="p-2 text-gray-400 hover:text-[#575C9C] transition-colors"><Icon icon="lucide:edit-3" className="w-4 h-4" /></button>
                                            <button onClick={() => onDeleteBookmark?.(bm.id)} className="p-2 text-gray-400 hover:text-red-500 transition-colors"><Icon icon="lucide:trash-2" className="w-4 h-4" /></button>
                                        </div>
                                    </div>
                                )) : (
                                    <div className="h-full flex flex-col items-center justify-center opacity-40 gap-3 mt-10">
                                        <Icon icon="lucide:bookmark" className="w-12 h-12" />
                                        <span className="text-[14px] font-medium">No bookmarks saved</span>
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </>
                )}

                
                
                


                {showSharePopup && <FlipbookSharePopup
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
                />}
            </AnimatePresence>
        </div>
    );

    if (effectiveIsLandscape) {
        return (
            <div className="w-full h-full overflow-hidden bg-[#DADBE8] relative">
                <Suspense fallback={
                    <div className="w-full h-full flex items-center justify-center bg-[#DADBE8]">
                        <div className="flex flex-col items-center gap-3">
                            <Icon icon="lucide:loader-2" className="w-8 h-8 text-[#575C9C] animate-spin" />
                            <span className="text-[#575C9C] text-sm font-bold">Scaling Layout...</span>
                        </div>
                    </div>
                }>
                    <Grid5Layout
                        {...({
                            ...props,
                            children,
                            settings,
                            bookName,
                            searchQuery,
                            setSearchQuery,
                            handleQuickSearch,
                            setShowThumbnailBarMemo: setShowThumbnailBar,
                            setShowTOCMemo: setShowTOC,
                            setShowAddNotesPopupMemo: setShowAddNotesPopup,
                            setShowAddBookmarkPopupMemo: setShowAddBookmarkPopup,
                            setShowViewBookmarkPopup,
                            setShowNotesViewerMemo: setShowNotesViewer,
                            bookRef,
                            pages,
                            setIsPlaying,
                            isAutoFlipping,
                            handleShare,
                            handleDownload,
                            handleFullScreen,
                            setShowProfilePopup,
                            logoSettings,
                            currentPage,
                            pagesCount: pages?.length || 0,
                            currentZoom,
                            setCurrentZoom,
                            onPageClick,
                            bookmarks,
                            notes,
                            onUpdateBookmark,
                            onDeleteBookmark,
                            profileSettings,
                            isSidebarOpen: false,
                            showViewBookmarkPopup,
                            activeLayout,
                            isTablet: false,
                            isMobile: false,
                            isMobileLandscape: true
                        })}
                    />
                    {renderPopups()}
                </Suspense>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full w-full overflow-hidden select-none relative">
            {/* Portrait Mobile Layout 5 */}
            <div className="flex flex-col h-full w-full overflow-hidden select-none relative bg-transparent">
                <div className="absolute inset-0 z-0 pointer-events-none" style={props.backgroundStyle} />
                {/* Top dark blue bar */}
                {!isPhysicalMobile && <div className="h-12 w-full shrink-0" style={{ backgroundColor: '#1e1e24' }} />}

                {/* Light Layout Header */}
                <header
                    className="z-50 px-5 pt-3 pb-2 flex flex-col gap-2 relative shrink-0"
                    style={props.backgroundSettings?.style === 'Solid' ? { backgroundColor: props.backgroundSettings?.color || getLayoutColor('page-bg', '#DADBE8') } : undefined}
                >
                    {/* Top Row: Search & Logo */}
                    <div className="flex items-center justify-between gap-3">
                        {/* Search Bar */}
                        {showSearch ? (
                            <div
                                className={`flex-1 rounded-full px-4 py-1.5 flex items-center gap-2.5 shadow-sm relative border transition-colors ${showSuggestions && recommendations.length > 0 ? 'z-20' : ''}`}
                                style={{
                                    backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                    borderColor: 'rgba(var(--toolbar-bg-rgb, 85, 85, 85), 0.15)'
                                }}
                            >
                                <Icon icon="lucide:search" className="w-4 h-4 opacity-80 shrink-0" style={{ color: getLayoutColor('toolbar-bg', '#555555') }} />
                                <input
                                    type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                    placeholder="Quick Search..."
                                    className="bg-transparent placeholder:text-current placeholder:opacity-70 text-[12px] outline-none w-full font-medium"
                                    style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                                    value={localSearchQuery}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setLocalSearchQuery(val);
                                        setShowSuggestions(true);
                                        if (val.length >= 1) {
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
                                            setRecommendations(results.slice(0, 5));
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
                                />
                                <AnimatePresence>
                                    {showSuggestions && recommendations.length > 0 && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -5 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -5 }}
                                            className="absolute top-full left-0 right-0 mt-1 rounded-xl shadow-xl border z-[100] overflow-hidden"
                                            style={{ backgroundColor: '#FFFFFF', borderColor: getLayoutColorRgba('dropdown-text', '87, 92, 156', '0.2') }}
                                        >
                                            <div
                                                className="flex flex-col py-1"
                                                style={{ backgroundColor: 'rgba(var(--dropdown-bg-rgb, 255, 255, 255), calc(0.2 + var(--dropdown-bg-opacity, 1) * 0.8))' }}
                                            >
                                                {recommendations.map((rec, idx) => (
                                                    <button key={idx} className="flex items-center justify-between px-4 py-2 hover:bg-black/5 transition-colors" style={{ color: getLayoutColorRgba('dropdown-text', '87, 92, 156', 1) }} onClick={() => { onPageClick(rec.pageNumber - 1); setRecommendations([]); setShowSuggestions(false); setLocalSearchQuery(rec.word); }}>
                                                        <span className="text-[12px] font-semibold">{rec.word}</span>
                                                        <span className="text-[10px] opacity-60 font-bold">{rec.pageNumber.toString().padStart(2, '0')}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        ) : <div className="flex-1" />}

                        {/* Brand Logo */}
                        <div className="flex items-center justify-end shrink-0">
                            <BrandLogo
                                logoSettings={logoSettings}
                                settings={settings}
                                isMobile={true}
                                theme="gray"
                            />
                        </div>
                    </div>

                    {/* Subheader: Book Name, Enquiry Button & Zoom Box */}
                    <div className="flex items-center justify-between gap-2 px-1 pt-1">
                        <div className="flex items-center flex-1 min-w-0">
                            {(leadFormSettings?.enquiryButton?.position || 'top-right') === 'top-left' && (
                                <EnquiryButton
                                    leadFormSettings={leadFormSettings}
                                    onOpenLeadForm={onOpenLeadForm}
                                    compact={true}
                                />
                            )}
                            <span className="text-[#575C9C] text-[13px] font-medium truncate flex-1 opacity-90" style={{ color: getLayoutColor('toolbar-text-main', '#575C9C') }}>
                                {/* bookName hidden in mobile layout */}
                            </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-auto">
                            {(leadFormSettings?.enquiryButton?.position || 'top-right') === 'top-right' && (
                                <EnquiryButton
                                    leadFormSettings={leadFormSettings}
                                    onOpenLeadForm={onOpenLeadForm}
                                    compact={true}
                                />
                            )}

                            {/* Zoom Reset Control */}
                            {settings?.viewing?.zoom !== false && (
                                <div
                                    className="flex items-center shrink-0 rounded-full p-[2px] shadow-sm pr-1"
                                    style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}
                                >
                                    <div className="flex items-center gap-1.5 px-1.5 py-1">
                                        <TooltipBtn
                                            icon="lucide:minus"
                                            label="Zoom Out"
                                            iconClass="w-[12px] h-[12px]"
                                            isBottomBar={false}
                                            onClick={() => propHandleZoomOut ? propHandleZoomOut() : setCurrentZoom(prev => Math.max(0.5, Math.round(((prev || 1) - 0.1) * 100) / 100))}
                                            className="active:scale-90 transition-transform flex items-center justify-center"
                                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                        />
                                        <span
                                            className="text-[9px] font-bold min-w-[22px] text-center"
                                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                        >
                                            {Math.round((currentZoom || 1) * 100)}%
                                        </span>
                                        <TooltipBtn
                                            icon="lucide:plus"
                                            label="Zoom In"
                                            iconClass="w-[12px] h-[12px]"
                                            isBottomBar={false}
                                            onClick={() => propHandleZoomIn ? propHandleZoomIn() : setCurrentZoom(prev => Math.min(effectiveMaxZoom, Math.round(((prev || 1) + 0.1) * 100) / 100))}
                                            className="active:scale-90 transition-transform flex items-center justify-center"
                                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                        />
                                    </div>
                                    <TooltipBtn
                                        label="Reset"
                                        isBottomBar={false}
                                        onClick={() => propResetZoom ? propResetZoom() : setCurrentZoom(1)}
                                        className="text-[9px] font-bold px-1.5 py-1 rounded-full shadow-sm active:scale-95 transition-all"
                                        style={{
                                            backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                            color: getLayoutColor('toolbar-bg', '#555555')
                                        }}
                                    >
                                        Reset
                                    </TooltipBtn>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Main Content Area */}
                <div className="flex-1 relative flex flex-col px-4 overflow-hidden">
                    {/* Book Area - Centered in the available space above the toolbar */}
                    <div className="flex-1 relative flex items-center justify-center" style={{ marginBottom: '100px' }}>
                        <div className="relative mt-0">
                            {/* Book Render */}
                            <div className="transition-transform duration-500 ease-out" style={{ transform: 'scale(1.2)', transformOrigin: 'center center' }}>
                                <div className="relative">
                                    {children}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Navigation Arrows - Left Side (Independent of book margin) */}
                    {showNextPrev && (
                        <div className="absolute left-1 top-1/2 -translate-y-1/2 z-[90] flex flex-col gap-6 items-center -mt-10 pointer-events-auto">
                            <button
                                className="p-2 active:scale-95 transition-transform"
                                style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                                onClick={() => bookRef.current?.pageFlip()?.flipPrev()}
                            >
                                <Icon icon="ph:caret-left-bold" className="w-5 h-5 opacity-60" />
                            </button>
                        </div>
                    )}

                    {/* Navigation Arrows - Right Side (Independent of book margin) */}
                    {showNextPrev && (
                        <div className="absolute right-1 top-1/2 -translate-y-1/2 z-[90] flex flex-col gap-6 items-center -mt-10 pointer-events-auto">
                            <button
                                className="p-2 active:scale-95 transition-transform"
                                style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                                onClick={() => bookRef.current?.pageFlip()?.flipNext()}
                            >
                                <Icon icon="ph:caret-right-bold" className="w-5 h-5 opacity-60" />
                            </button>
                        </div>
                    )}

                    {/* Bottom Toolbar & Controls Area - Pinned to bottom */}
                    <div className="absolute bottom-0 left-6 right-6 z-50 flex flex-col gap-1.5 pb-4 pt-2">

                        {/* Portrait Thumbnail Bar - Matching Screenshot UI */}
                        <AnimatePresence>
                            {showThumbnailBar && (
                                <motion.div
                                    initial={{ opacity: 0, y: 15, scale: 0.98 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: 15, scale: 0.98 }}
                                    className={`relative z-[150] w-full mx-auto ${spreads.length === 1 ? 'rounded-lg' : 'rounded-full'} shadow-[0_4px_16px_rgba(0,0,0,0.08)] flex items-center border overflow-hidden mb-2`}
                                    style={{
                                        backgroundColor: '#FFFFFF',
                                        borderColor: getLayoutColorRgba('dropdown-text', '87, 92, 156', 1),
                                        height: '60px'
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div
                                        className="w-full h-full flex items-center px-2"
                                        style={{ backgroundColor: 'rgba(var(--dropdown-bg-rgb, 255, 255, 255), calc(0.2 + var(--dropdown-bg-opacity, 1) * 0.8))' }}
                                    >
                                        {/* Left Navigation */}
                                        {canScrollLeft ? (
                                            <button
                                                className="w-6 h-full flex items-center justify-center hover:scale-110 transition-all shrink-0"
                                                onClick={(e) => { e.stopPropagation(); if (scrollRef.current) scrollRef.current.scrollBy({ left: -150, behavior: 'smooth' }); }}
                                                style={{ color: getLayoutColorRgba('dropdown-text', '87, 92, 156', 1) }}
                                            >
                                                <Icon icon="ph:caret-left" className="w-5 h-5" />
                                            </button>
                                        ) : (
                                            <div className="w-6 h-full shrink-0" />
                                        )}

                                        {/* Thumbnails Container */}
                                        <div
                                            ref={scrollRef}
                                            onScroll={checkScroll}
                                            className="flex-1 flex overflow-x-auto no-scrollbar scroll-smooth items-center h-full gap-2"
                                        >
                                            {spreads.map((spread, idx) => {
                                                const isSelected = spread.indices.includes(currentPage);

                                                return (
                                                    <div
                                                        key={idx}
                                                        className="thumbnail-item relative flex flex-col items-center shrink-0 cursor-pointer transition-all duration-300 group"
                                                        style={{ width: 'calc((100% - 16px) / 3)' }}
                                                        onClick={(e) => { e.stopPropagation(); onPageClick(spread.indices[0]); }}
                                                    >
                                                        {/* Thumbnail Container with Theme-based Border */}
                                                        <div
                                                            className="w-full h-[46px] bg-white border transition-all rounded-[2px] overflow-hidden relative"
                                                            style={{
                                                                borderColor: getLayoutColorRgba('dropdown-text', '87, 92, 156', 1),
                                                                borderWidth: '1px'
                                                            }}
                                                        >
                                                            <div className="flex w-full h-full gap-0 bg-white justify-center relative">
                                                                {spread.pages.map((page, pIdx) => {
                                                                    const pageWidth = 400;
                                                                    const pageHeight = 566;
                                                                    const availableWidth = 35;
                                                                    const availableHeight = 44;
                                                                    const thumbScale = Math.min(availableWidth / pageWidth, availableHeight / pageHeight) * 0.95;

                                                                    return (
                                                                        <div key={`${idx}-${pIdx}`} className="flex-1 max-w-[50%] bg-white overflow-hidden relative flex items-center justify-center">
                                                                            <PageThumbnail
                                                                                html={page.html || page.content}
                                                                                index={spread.indices[pIdx]}
                                                                                scale={thumbScale}
                                                                            />
                                                                            {/* Simple Page Fold/Curl Effect for Visual Match */}
                                                                            {pIdx === 1 && (
                                                                                <div className="absolute top-0 right-0 w-[8px] h-[8px] bg-white shadow-[-1px_1px_2px_rgba(0,0,0,0.1)] z-10"
                                                                                    style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)', transform: 'rotate(180deg)' }} />
                                                                            )}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>

                                                            {/* Selected Overlay - Uses Popup Color 1 & Color 2 with Opacity */}
                                                            {isSelected && (
                                                                <div
                                                                    className="absolute inset-0 flex items-center justify-center z-20 backdrop-blur-[0.5px]"
                                                                    style={{ backgroundColor: 'rgba(var(--dropdown-bg-rgb, 0, 0, 0), calc(var(--dropdown-bg-opacity, 1) * 0.6))' }}
                                                                >
                                                                    <span
                                                                        className="text-[8px] font-semibold whitespace-nowrap"
                                                                        style={{ color: getLayoutColorRgba('dropdown-text', '255, 255, 255', 1) }}
                                                                    >
                                                                        Page {spread.indices[0] + 1} / {pages.length}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {/* Right Navigation */}
                                        {canScrollRight ? (
                                            <button
                                                className="w-6 h-full flex items-center justify-center hover:scale-110 transition-all shrink-0"
                                                onClick={(e) => { e.stopPropagation(); if (scrollRef.current) scrollRef.current.scrollBy({ left: 150, behavior: 'smooth' }); }}
                                                style={{ color: getLayoutColorRgba('dropdown-text', '87, 92, 156', 1) }}
                                            >
                                                <Icon icon="ph:caret-right" className="w-5 h-5" />
                                            </button>
                                        ) : (
                                            <div className="w-6 h-full shrink-0" />
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* Main Icon Toolbar - Capsule shape */}
                        <div className={`rounded-full px-5 ${addTextBelowIcons ? 'h-[44px]' : 'h-[34px]'} flex items-center justify-between shadow-xl`} style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}>
                            {(settings?.navigation?.tableOfContents !== false) && (
                                <TooltipBtn
                                    icon="mdi:table-of-contents"
                                    label="TOC"
                                    iconClass="w-4 h-4"
                                    showTextBelow={addTextBelowIcons}
                                    textFont={textFont}
                                    textColor={getLayoutColor('toolbar-text-main', '#FFFFFF')}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const nextState = !showTOC;
                                        setShowTOC(nextState);
                                        if (nextState) {
                                            setShowThumbnailBar(false);
                                            setShowProfilePopup(false);
                                            setShowSoundPopup(false);
                                        }
                                    }}
                                    className="opacity-90 hover:opacity-100 hover:scale-110 active:scale-90 transition-all"
                                    style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                />
                            )}
                            {(settings?.navigation?.pageThumbnails !== false) && (
                                <TooltipBtn
                                    icon="ep:menu"
                                    label="Thumbnails"
                                    iconClass="w-4 h-4"
                                    showTextBelow={addTextBelowIcons}
                                    textFont={textFont}
                                    textColor={getLayoutColor('toolbar-text-main', '#FFFFFF')}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const nextState = !showThumbnailBar;
                                        setShowThumbnailBar(nextState);
                                        if (nextState) {
                                            setShowTOC(false);
                                            setShowProfilePopup(false);
                                            setShowSoundPopup(false);
                                        }
                                    }}
                                    className="opacity-90 hover:opacity-100 hover:scale-110 active:scale-90 transition-all"
                                    style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                />
                            )}

                            {(settings?.interaction?.gallery !== false) && (
                                <TooltipBtn
                                    icon="clarity:image-gallery-solid"
                                    label="Gallery"
                                    iconClass="w-[18px] h-[18px]"
                                    showTextBelow={addTextBelowIcons}
                                    textFont={textFont}
                                    textColor={getLayoutColor('toolbar-text-main', '#FFFFFF')}
                                    onClick={() => {
                                        setShowThumbnailBar(false);
                                        setShowTOC(false);
                                        setShowProfilePopup(false);
                                        setShowSoundPopup(false);
                                        props.setShowGalleryPopup?.(true);
                                    }}
                                    className="opacity-90 hover:opacity-100 hover:scale-110 active:scale-90 transition-all"
                                    style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                />
                            )}
                            {showSound && (
                                <TooltipBtn
                                    icon="solar:music-notes-bold"
                                    label="Sound"
                                    iconClass="w-[18px] h-[18px]"
                                    showTextBelow={addTextBelowIcons}
                                    textFont={textFont}
                                    textColor={getLayoutColor('toolbar-text-main', '#FFFFFF')}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const nextState = !showSoundPopup;
                                        setShowSoundPopup(nextState);
                                        if (nextState) {
                                            setShowThumbnailBar(false);
                                            setShowTOC(false);
                                            setShowProfilePopup(false);
                                        }
                                    }}
                                    className="opacity-90 hover:opacity-100 hover:scale-110 active:scale-90 transition-all"
                                    style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                />
                            )}
                            {(settings?.shareExport?.share !== false) && (
                                <TooltipBtn
                                    icon="mage:share-fill"
                                    label="Share"
                                    iconClass="w-[18px] h-[18px]"
                                    showTextBelow={addTextBelowIcons}
                                    textFont={textFont}
                                    textColor={getLayoutColor('toolbar-text-main', '#FFFFFF')}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleShare();
                                        setShowThumbnailBar(false);
                                        setShowTOC(false);
                                    }}
                                    className="opacity-90 hover:opacity-100 hover:scale-110 active:scale-90 transition-all"
                                    style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                />
                            )}
                            {(settings?.shareExport?.download !== false) && (
                                <TooltipBtn
                                    icon="meteor-icons:download"
                                    label="Download"
                                    iconClass="w-[18px] h-[18px]"
                                    showTextBelow={addTextBelowIcons}
                                    textFont={textFont}
                                    textColor={getLayoutColor('toolbar-text-main', '#FFFFFF')}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleDownload();
                                        setShowThumbnailBar(false);
                                        setShowTOC(false);
                                    }}
                                    className="opacity-90 hover:opacity-100 hover:scale-110 active:scale-90 transition-all"
                                    style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                />
                            )}
                        </div>

                        {/* Play and Progress Bar Row - Matching Screenshot UI */}
                        <div className="flex items-center gap-2 px-1">
                            <div className="flex-1 h-[34px] rounded-full px-5 flex items-center gap-4 shadow-xl" style={{ backgroundColor: getLayoutColor('bottom-toolbar-bg', getLayoutColor('toolbar-bg', '#555555')) }}>
                                <div className="flex items-center gap-3 shrink-0">
                                    {showFirstLast && (
                                        <TooltipBtn
                                            icon="lucide:skip-back"
                                            iconStrokeWidth="2"
                                            label="First"
                                            iconClass="w-3.5 h-3.5"
                                            onClick={() => onPageClick(0)}
                                            className="active:scale-90 transition-all flex items-center justify-center"
                                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                        />
                                    )}
                                    {showAutoFlip && (
                                        <TooltipBtn
                                            icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"}
                                            label={isAutoFlipping ? "Pause" : "Play"}
                                            iconClass="w-4 h-4"
                                            onClick={() => setIsPlaying(!isAutoFlipping)}
                                            className="active:scale-90 transition-all flex items-center justify-center"
                                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                        />
                                    )}
                                    {showFirstLast && (
                                        <TooltipBtn
                                            icon="lucide:skip-forward"
                                            iconStrokeWidth="2"
                                            label="Last"
                                            iconClass="w-3.5 h-3.5"
                                            onClick={() => onPageClick(pages.length - 1)}
                                            className="active:scale-90 transition-all flex items-center justify-center"
                                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                        />
                                    )}
                                </div>

                                {/* Progress Bar */}
                                {showPageQuickAccess && (
                                    <div
                                        ref={progressRef}
                                        className="flex-1 h-[3px] rounded-full cursor-pointer relative overflow-hidden"
                                        style={{ backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.2) }}
                                        onClick={handleProgressClick}
                                    >
                                        <div
                                            className="absolute left-0 top-0 h-full transition-all duration-300 rounded-full"
                                            style={{ width: `${Math.max(0, progressPercentage)}%`, backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                        />
                                    </div>
                                )}
                            </div>

                            {showFullscreen && (
                                <TooltipBtn
                                    icon="lucide:fullscreen"
                                    label="Fullscreen"
                                    iconClass="w-4 h-4"
                                    onClick={() => handleFullScreen()}
                                    className="w-[34px] h-[34px] rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-all shadow-xl"
                                    style={{ backgroundColor: getLayoutColor('bottom-toolbar-bg', getLayoutColor('toolbar-bg', '#555555')), color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                                />
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* SHARED Sidebars and Popups */}
            <AnimatePresence>
                {/* Global Popups Area handled by renderPopups */}

                {/* Global Popups */}
                {/* Global Popups Area */}
                {renderPopups()}
            </AnimatePresence>
        </div>
    );
};

export default MobileLayout5;
