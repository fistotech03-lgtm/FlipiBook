import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';





import Sound from '../../popups/Sound';
import FlipbookSharePopup from '../../popups/FlipbookSharePopup';
import TableOfContentsPopup from '../../popups/TableOfContentsPopup';
import BrandLogo from '../../common/BrandLogo';
import EnquiryButton from '../../common/EnquiryButton';
import MobileZoomPill from '../../common/MobileZoomPill';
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
        <div className="w-full h-full relative overflow-hidden bg-white">
            <iframe
                className="absolute top-1/2 left-1/2 border-none pointer-events-none"
                srcDoc={srcDoc}
                title={`Thumb ${index}`}
                style={{
                    width: '400px',
                    height: '566px',
                    transform: `translate(-50%, -50%) scale(${scale})`,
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

const MobileLayout6 = (props) => {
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
        isLandscape = false,
        isPublished,
        offset = 0,
        layoutColors = [],
        currentZoom = 1,
        setCurrentZoom,
        handleZoomIn,
        handleZoomOut,
        resetZoom,
        maxZoom = 2,
        leadFormSettings,
        onOpenLeadForm,
    } = props;

    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');
    const [recommendations, setRecommendations] = useState([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const progressRef = useRef(null);
    const scrollRef = useRef(null);

    const isPhysicalMobile = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    const [showBookmarkOptions, setShowBookmarkOptions] = useState(false);
    const [showNotesOptions, setShowNotesOptions] = useState(false);
    const [showThumbnails, setShowThumbnails] = useState(false);
    const [localShowTOC, setLocalShowTOC] = useState(false);
    const [localShowProfile, setLocalShowProfile] = useState(false);
    const [isMenuOpen, setIsMenuOpen] = useState(false);

    const closeAllPopups = () => {
        setShowThumbnails(false);
        setLocalShowTOC(false);
        setShowSoundPopup?.(false);
        setLocalShowProfile(false);
        props.setShowGalleryPopup?.(false);
        setShowSharePopup?.(false);
        setShowExportPopup?.(false);
    };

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
        };
    }, [activeLayout]);

    const renderPopups = () => (
        <div className="absolute inset-0 pointer-events-none z-[2000]">








            {showSharePopup && (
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
        </div>
    );

    return (
        <div className="flex flex-col h-full w-full overflow-hidden select-none relative bg-transparent">
            <div className="absolute inset-0 z-0 pointer-events-none" style={props.backgroundStyle} />
            <div className="flex flex-col h-full w-full z-10 relative pointer-events-none">
            {renderPopups()}

            {/* Notch Spacer */}
            {!isPhysicalMobile && <div className="absolute top-0 left-0 right-0 h-10 z-[60] bg-[#1e1e24] pointer-events-none" />}

            {/* Header */}
            <header className={`absolute ${!isPhysicalMobile ? 'top-10' : 'top-2'} left-2 right-2 z-50 px-2 py-2 flex flex-col gap-3 pointer-events-none`}>
                <div className="flex items-center justify-between px-1 mt-1">
                    <span className="text-[13px] font-medium opacity-90 truncate flex-1 pointer-events-auto" style={{ color: getLayoutColor('toolbar-text', '#333333') }}>{/* {bookName} */}</span>
                    <div className="flex items-center justify-end shrink-0 gap-2 pointer-events-auto">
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
                            theme="gray"
                        />
                    </div>
                </div>

                {showSearch && (
                    <div className="flex items-center gap-3 pointer-events-auto">
                        <div className="flex-1 rounded-lg px-3 py-2 flex items-center gap-3 shadow-md backdrop-blur-md relative border border-black/10"
                             style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '85, 85, 85', 0.95) }}
                        >
                            <Icon icon="lucide:search" className="w-5 h-5 shrink-0" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }} />
                            <input
                                type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                placeholder="Quick Search..."
                                className="bg-transparent placeholder:text-current placeholder:opacity-60 text-[13px] outline-none w-full font-medium"
                                style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}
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
                                        setRecommendations(results.slice(0, 6));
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
                                        className="absolute top-full left-0 right-0 mt-2 bg-white rounded-lg shadow-2xl border border-gray-100 z-[100] overflow-hidden"
                                    >
                                        <div className="flex flex-col py-1.5">
                                            {recommendations.map((rec, idx) => (
                                                <button
                                                    key={idx}
                                                    className="flex items-center justify-between px-4 py-2 hover:bg-gray-100 transition-colors text-gray-700"
                                                    onClick={() => {
                                                        onPageClick(rec.pageNumber - 1);
                                                        setRecommendations([]);
                                                        setShowSuggestions(false);
                                                        setLocalSearchQuery(rec.word);
                                                    }}
                                                >
                                                    <span className="text-[13px] font-semibold">{rec.word}</span>
                                                    <span className="text-[11px] opacity-60 font-bold">{rec.pageNumber.toString().padStart(2, '0')}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                )}
                <div className={`flex items-center justify-between gap-3 ${!showSearch ? 'mt-4' : ''} pointer-events-none`}>
                    {/* Menu Toggle Button */}
                    <button
                        className="flex items-center justify-center shrink-0 w-10 h-10 rounded-lg border border-black/10 transition-all active:scale-95 shadow-md backdrop-blur-md pointer-events-auto"
                        style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '85, 85, 85', 0.95), color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}
                        onClick={() => setIsMenuOpen(!isMenuOpen)}
                    >
                        <Icon icon={isMenuOpen ? "lucide:x" : "lucide:menu"} className="w-6 h-6" />
                    </button>

                    <MobileZoomPill
                        currentZoom={currentZoom}
                        setCurrentZoom={setCurrentZoom}
                        handleZoomIn={handleZoomIn}
                        handleZoomOut={handleZoomOut}
                        resetZoom={resetZoom}
                        maxZoom={maxZoom}
                        settings={settings}
                    />
                </div>
            </header>

            <div className="flex-1 relative flex overflow-hidden w-full h-full pointer-events-none">
                {/* Vertical Toolbar on Left */}
                {isMenuOpen && (
                    <div
                        className={`absolute left-4 top-1/2 -translate-y-1/2 w-12 min-h-[40%] max-h-[80%] flex flex-col items-center justify-evenly py-4 shadow-2xl z-40 rounded-xl backdrop-blur-md border border-white/10 pointer-events-auto gap-2`}
                        style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', 0.95) }}
                    >
                        {(settings?.navigation?.pageThumbnails !== false) && (
                            <div className="flex flex-col items-center justify-center">
                                <button onClick={() => {
                                    const willShow = !showThumbnails;
                                    closeAllPopups();
                                    if (willShow) setShowThumbnails(true);
                                }} className="hover:scale-110 active:scale-95 transition-transform p-1" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="ph:squares-four-fill" className="w-[18px] h-[18px]" />
                                </button>
                                {addTextBelowIcons && <span className="text-[8px] font-medium text-center leading-tight mt-0.5" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Thumbnails</span>}
                            </div>
                        )}
                        {(settings?.navigation?.tableOfContents !== false) && (
                            <div className="flex flex-col items-center justify-center">
                                <button onClick={() => {
                                    const willShow = !localShowTOC;
                                    closeAllPopups();
                                    if (willShow) setLocalShowTOC(true);
                                }} className="hover:scale-110 active:scale-95 transition-transform p-1" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="fluent:text-bullet-list-24-filled" className="w-[18px] h-[18px]" />
                                </button>
                                {addTextBelowIcons && <span className="text-[8px] font-medium text-center leading-tight mt-0.5" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>TOC</span>}
                            </div>
                        )}

                        {(settings?.interaction?.gallery !== false) && (
                            <div className="flex flex-col items-center justify-center">
                                <button onClick={() => { 
                                    const willShow = !props.showGalleryPopup;
                                    closeAllPopups();
                                    if (willShow && props.setShowGalleryPopup) props.setShowGalleryPopup(true);
                                }} className="hover:scale-110 active:scale-95 transition-transform p-1" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="clarity:image-gallery-solid" className="w-[18px] h-[18px]" />
                                </button>
                                {addTextBelowIcons && <span className="text-[8px] font-medium text-center leading-tight mt-0.5" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Gallery</span>}
                            </div>
                        )}
                        {showSound && (
                            <div className="flex flex-col items-center justify-center">
                                <button onClick={() => {
                                    const willShow = !showSoundPopup;
                                    closeAllPopups();
                                    if (willShow) setShowSoundPopup?.(true);
                                }} className="hover:scale-110 active:scale-95 transition-transform p-1" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="solar:music-notes-bold" className="w-[18px] h-[18px]" />
                                </button>
                                {addTextBelowIcons && <span className="text-[8px] font-medium text-center leading-tight mt-0.5" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Sound</span>}
                            </div>
                        )}

                        {(settings?.shareExport?.share !== false) && (
                            <div className="flex flex-col items-center justify-center">
                                <button onClick={() => { closeAllPopups(); handleShare ? handleShare() : setShowSharePopup(true); }} className="hover:scale-110 active:scale-95 transition-transform p-1" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="mage:share-fill" className="w-[17px] h-[17px]" />
                                </button>
                                {addTextBelowIcons && <span className="text-[8px] font-medium text-center leading-tight mt-0.5" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Share</span>}
                            </div>
                        )}
                        {(settings?.shareExport?.download !== false) && (
                            <div className="flex flex-col items-center justify-center">
                                <button onClick={() => { closeAllPopups(); if (handleDownload) handleDownload(); else setShowExportPopup(true); }} className="hover:scale-110 active:scale-95 transition-transform p-1" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="meteor-icons:download" className="w-[17px] h-[17px]" />
                                </button>
                                {addTextBelowIcons && <span className="text-[8px] font-medium text-center leading-tight mt-0.5" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Download</span>}
                            </div>
                        )}
                        {showFullscreen && (
                            <div className="flex flex-col items-center justify-center">
                                <button onClick={() => { closeAllPopups(); handleFullScreen?.(); }} className="hover:scale-110 active:scale-95 transition-transform p-1" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="lucide:scan" className="w-[17px] h-[17px]" />
                                </button>
                                {addTextBelowIcons && <span className="text-[8px] font-medium text-center leading-tight mt-0.5" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Fullscreen</span>}
                            </div>
                        )}
                    </div>
                )}

                {/* Main Content Area */}
                <div className="flex-1 relative overflow-hidden flex flex-col pointer-events-auto" style={{ backgroundColor: "transparent" }}>
                    {/* Navigation Arrows */}
                    {showNextPrev && (
                        <>
                            <button
                                className="absolute left-[2%] top-1/2 -translate-y-1/2 z-20 flex items-center justify-center p-1 active:scale-90 transition-transform"
                                style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                                onClick={() => bookRef.current?.pageFlip()?.flipPrev()}
                            >
                                <Icon icon="ph:caret-left-light" strokeWidth="4" className="w-8 h-8 opacity-70" />
                            </button>
                            <button
                                className="absolute right-[2%] top-1/2 -translate-y-1/2 z-20 flex items-center justify-center p-1 active:scale-90 transition-transform"
                                style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                                onClick={() => bookRef.current?.pageFlip()?.flipNext()}
                            >
                                <Icon icon="ph:caret-right-light" strokeWidth="4" className="w-8 h-8 opacity-70" />
                            </button>
                        </>
                    )}

                    {/* Flipbook Canvas */}
                    <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-transparent pt-20 pb-10">
                        <div className="relative">
                            <div className="transition-transform duration-300 shadow-2xl" style={{ transform: 'scale(1.2)', transformOrigin: 'center center' }}>
                                {children}
                            </div>
                        </div>
                    </div>

                    <AnimatePresence>
                        {localShowTOC && !showThumbnails && !showSoundPopup && !props.showGalleryPopup && !showSharePopup && !showExportPopup && (
                            <TableOfContentsPopup
                                onClose={() => setLocalShowTOC(false)}
                                settings={settings?.tocSettings}
                                layoutColors={layoutColors}
                                activeLayout={6}
                                isMobile={true}
                                onNavigate={(pageIndex) => {
                                    onPageClick(pageIndex);
                                    setLocalShowTOC(false);
                                }}
                            />
                        )}
                    </AnimatePresence>




                    {/* Thumbnail Popup (Floating) */}
                    <AnimatePresence>
                        {(settings?.navigation?.pageThumbnails ?? true) && showThumbnails && !localShowTOC && !showSoundPopup && !props.showGalleryPopup && !showSharePopup && !showExportPopup && (
                            <motion.div
                                initial={{ opacity: 0, y: 30 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 30 }}
                                transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                                className="absolute left-[72px] top-[19%] bottom-[74px] w-[240px] z-[170] flex flex-col shadow-2xl rounded-t-[18px] overflow-hidden border border-b-0 backdrop-blur-xl pointer-events-auto"
                                style={{
                                    backgroundColor: getLayoutColorAlpha('toc-bg', '85, 85, 85', 0.6),
                                    borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.3)
                                }}
                            >
                                <div
                                    className="flex items-center justify-between px-4 py-3 border-b shrink-0"
                                    style={{ borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.2) }}
                                >
                                    <span className="text-[14px] font-bold tracking-tight" style={{ color: getLayoutColor('toc-text', '#555555') }}>Thumbnails</span>
                                    <button
                                        onClick={() => setShowThumbnails(false)}
                                        className="p-1 rounded-full hover:bg-black/5 transition-colors"
                                        style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: 0.7 }}
                                    >
                                        <Icon icon="lucide:x" className="w-4 h-4" />
                                    </button>
                                </div>
                                <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar px-3 py-3">
                                    <div className="grid grid-cols-2 gap-x-2.5 gap-y-5 items-start">
                                        {spreads.map((spread, idx) => {
                                            const isSelected = spread.indices.includes(currentPage);
                                            return (
                                                <div
                                                    key={idx}
                                                    className={`bg-white rounded-lg flex flex-col cursor-pointer transition-all p-1.5 shadow-sm border ${isSelected ? 'ring-2 ring-white border-transparent' : 'border-transparent hover:border-white/50'} ${idx % 2 !== 0 ? 'mt-5' : ''}`}
                                                    onClick={() => { onPageClick(spread.indices[0]); setShowThumbnails(false); }}
                                                >
                                                    <div className="w-full aspect-[1.4/1] rounded-md overflow-hidden bg-gray-50 flex gap-0.5 border border-gray-100">
                                                        {spread.pages.map((page, pIdx) => (
                                                            <div key={pIdx} className="flex-1 h-full relative">
                                                                <PageThumbnail html={page.html || page.content} index={spread.indices[pIdx]} scale={0.12} />
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <div className="flex justify-center mt-1">
                                                        <span className={`text-[9px] ${isSelected ? 'font-bold text-[#555555]' : 'font-medium text-[#555555]/70'}`}>
                                                            {spread.label}
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            {/* Floating Footer Toolbar */}
            <div className="absolute bottom-6 left-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
                <div className="w-full rounded-2xl p-3 flex flex-col gap-2 shadow-xl backdrop-blur-md border border-black/10 pointer-events-auto" style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', 0.95) }}>
                    <div className="flex items-center gap-4 px-2 w-full">
                        <div className="flex items-center gap-4 shrink-0">
                            {showFirstLast && (
                                <button onClick={() => onPageClick(0)} className="active:scale-90 transition-transform" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="lucide:skip-back" strokeWidth="3" className="w-4 h-4" />
                                </button>
                            )}
                            {showAutoFlip && (
                                <button onClick={() => setIsPlaying(!isAutoFlipping)} className="active:scale-90 transition-transform" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className="w-6 h-6" />
                                </button>
                            )}
                            {showFirstLast && (
                                <button onClick={() => onPageClick(pages.length - 1)} className="active:scale-90 transition-transform" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="lucide:skip-forward" strokeWidth="3" className="w-4 h-4" />
                                </button>
                            )}
                        </div>

                        {showPageQuickAccess && (
                            <div className="flex-1 flex items-center pr-2">
                                <div ref={progressRef} className="h-2 w-full rounded-full cursor-pointer relative overflow-hidden shadow-inner border border-black/5"
                                    style={{ backgroundColor: 'rgba(var(--toolbar-text-main-rgb, 255, 255, 255), calc(var(--toolbar-text-main-opacity, 1) * 0.2))' }}
                                    onClick={handleProgressClick}>
                                    <div
                                        className="absolute left-0 top-0 h-full transition-all duration-300 rounded-full"
                                        style={{ width: `${Math.max(1, progressPercentage)}%`, backgroundColor: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            </div>

        </div>
    );
};

export default MobileLayout6;
