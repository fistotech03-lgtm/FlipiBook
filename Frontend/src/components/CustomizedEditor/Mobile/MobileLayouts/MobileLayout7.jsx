import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { AnimatePresence, motion } from 'framer-motion';
import FlipbookSharePopup from '../../popups/FlipbookSharePopup';
import TableOfContentsPopup from '../../popups/TableOfContentsPopup';
import BrandLogo from '../../common/BrandLogo';
import EnquiryButton from '../../common/EnquiryButton';
import MobileZoomPill from '../../common/MobileZoomPill';
import { isPdfBook } from '../../Tablet/TabletLayouts/useTabletThumbnailSize';





import Sound from '../../popups/Sound';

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
                className="border-none pointer-events-none shrink-0"
                srcDoc={srcDoc}
                title={`Thumb ${index}`}
                style={{
                    width: '400px',
                    height: '566px',
                    transform: `scale(${scale})`,
                    transformOrigin: 'center center',
                    backgroundColor: 'white',
                    flexShrink: 0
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

const MobileLayout7 = (props) => {
    const {
        children,
        pages,
        currentPage,
        onPageClick,
        bookName,
        settings,
        logoSettings,
        notes,
        onAddNote,
        onDeleteNote,
        bookmarks,
        onAddBookmark,
        onDeleteBookmark,
        onUpdateBookmark,
        bookmarkSettings,
        isMuted,
        setIsMuted,
        isFlipMuted,
        setIsFlipMuted,
        flipTrigger,
        otherSetupSettings,
        onUpdateOtherSetup,

        activeLayout,
        showTOC,
        setShowTOC,
        showAddNotesPopup,
        setShowAddNotesPopup,
        showNotesViewer,
        setShowNotesViewer,
        showAddBookmarkPopup,
        setShowAddBookmarkPopup,
        showViewBookmarkPopup,
        setShowViewBookmarkPopup,
        showProfilePopup,
        setShowProfilePopup,
        showSoundPopup,
        setShowSoundPopup,
        showExportPopup,
        setShowExportPopup,
        showSharePopup,
        setShowSharePopup,
        setSearchQuery,
        handleQuickSearch,
        handleShare,
        handleDownload,
        handleFullScreen,
        isAutoFlipping,
        setIsPlaying,
        isLandscape = false,
        currentZoom = 1,
        setCurrentZoom,
        handleZoomIn,
        handleZoomOut,
        resetZoom,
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

    const [localSearchQuery, setLocalSearchQuery] = useState('');
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [recommendations, setRecommendations] = useState([]);
    const [showThumbnails, setShowThumbnails] = useState(false);
    const [localShowTOC, setLocalShowTOC] = useState(false);
    const [localShowProfile, setLocalShowProfile] = useState(false);
    const [showNotesOptions, setShowNotesOptions] = useState(false);
    const [showBookmarkOptions, setShowBookmarkOptions] = useState(false);

    const isPhysicalMobile = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    const scrollRef = useRef(null);
    const bookRef = useRef(null);

    const spreads = useMemo(() => {
        const result = [];
        for (let i = 0; i < pages.length; i += 2) {
            if (i === 0) {
                result.push({
                    pages: [pages[0]],
                    indices: [0],
                    label: 'Page 01'
                });
            } else {
                const p1 = pages[i - 1];
                const p2 = pages[i];
                if (p1 && p2) {
                    result.push({
                        pages: [p1, p2],
                        indices: [i - 1, i],
                        label: `Page ${String(i).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
                    });
                } else if (p1) {
                    result.push({
                        pages: [p1],
                        indices: [i - 1],
                        label: `Page ${String(i).padStart(2, '0')}`
                    });
                }
            }
        }
        return result;
    }, [pages]);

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
            <AnimatePresence>
                {localShowTOC && (
                    <TableOfContentsPopup
                        onClose={() => setLocalShowTOC(false)}
                        settings={settings?.tocSettings}
                        activeLayout={7}
                        isMobile={true}
                        isLandscape={isLandscape}
                        layoutColors={props.layoutColors}
                        onNavigate={(pageIndex) => {
                            onPageClick(pageIndex);
                            setLocalShowTOC(false);
                        }}
                    />
                )}
            </AnimatePresence>

            
            
            
            

            <Sound
                isOpen={showSoundPopup}
                onClose={() => setShowSoundPopup(false)}
                activeLayout={activeLayout}
                otherSetupSettings={otherSetupSettings}
                onUpdateOtherSetup={onUpdateOtherSetup}
                isMuted={isMuted}
                setIsMuted={setIsMuted}
                isFlipMuted={isFlipMuted}
                setIsFlipMuted={setIsFlipMuted}
                flipTrigger={flipTrigger}
                settings={settings}
                isMobile={true}
            />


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

            {/* Header (Floating) */}
            <header className={`absolute ${!isPhysicalMobile ? 'top-12' : 'top-4'} left-4 right-4 z-50 flex flex-col gap-2 pointer-events-none`}>
                <div className="flex items-center justify-between gap-3 w-full">
                    {showSearch ? (
                    <div className="flex-1 max-w-[65%] pointer-events-auto">
                        {/* Search Bar */}
                        <div
                            className="rounded-full px-3.5 py-1.5 flex items-center gap-2.5 shadow-lg relative border backdrop-blur-md transition-colors"
                            style={{
                                backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                borderColor: 'rgba(var(--toolbar-bg-rgb, 85, 85, 85), 0.2)'
                            }}
                        >
                            <Icon icon="lucide:search" className="w-4 h-4 shrink-0" style={{ color: getLayoutColor('toolbar-bg', '#555555') }} />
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
                                        setRecommendations(results.slice(0, 6));
                                    } else {
                                        setRecommendations([]);
                                    }
                                }}
                            />
                            <AnimatePresence>
                                {showSuggestions && recommendations.length > 0 && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -5 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -5 }}
                                        className="absolute top-full left-0 right-0 mt-2 bg-white/95 backdrop-blur-md rounded-xl shadow-2xl border border-white/20 z-[100] overflow-hidden"
                                    >
                                        <div className="flex flex-col py-1.5">
                                            {recommendations.map((rec, idx) => (
                                                <button
                                                    key={idx}
                                                    className="flex items-center justify-between px-4 py-2 hover:bg-[#575C9C]/5 transition-colors text-[#575C9C]"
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
                ) : (
                    <div className="flex-1" />
                )}

                <div className="flex items-center justify-end shrink-0 pointer-events-auto">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isMobile={true}
                        theme="gray"
                    />
                </div>
                </div>
                <div className="flex items-center justify-between gap-2 pointer-events-none">
                    <div className="flex items-center">
                        {(leadFormSettings?.enquiryButton?.position || 'top-right') === 'top-left' && (
                            <EnquiryButton
                                leadFormSettings={leadFormSettings}
                                onOpenLeadForm={onOpenLeadForm}
                                compact={true}
                                className="pointer-events-auto"
                            />
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {(leadFormSettings?.enquiryButton?.position || 'top-right') === 'top-right' && (
                            <EnquiryButton
                                leadFormSettings={leadFormSettings}
                                onOpenLeadForm={onOpenLeadForm}
                                compact={true}
                                className="pointer-events-auto"
                            />
                        )}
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
                </div>
            </header>

            {/* Main Content */}
            <main className="flex-1 relative flex flex-col overflow-hidden pointer-events-auto">
                {/* Navigation Arrows */}
                {showNextPrev && (
                    <>
                        <button
                            className="absolute left-[2%] top-1/2 -translate-y-1/2 z-20 active:scale-90 transition-transform"
                            style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                            onClick={() => onPageClick(Math.max(0, currentPage - 1))}
                        >
                            <Icon icon="ph:caret-left-light" className="w-10 h-10 opacity-60" strokeWidth="4" />
                        </button>
                        <button
                            className="absolute right-[2%] top-1/2 -translate-y-1/2 z-20 active:scale-90 transition-transform"
                            style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
                            onClick={() => onPageClick(Math.min(pages.length - 1, currentPage + 1))}
                        >
                            <Icon icon="ph:caret-right-light" className="w-10 h-10 opacity-60" strokeWidth="4" />
                        </button>
                    </>
                )}

                {/* Flipbook Area */}
                <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-transparent pt-10 pb-20">
                    <div className="relative">
                        <div className="transition-transform duration-300 shadow-2xl" style={{ transform: 'scale(1.2)', transformOrigin: 'center center' }}>
                            {children}
                        </div>
                    </div>
                </div>

            </main>

            {/* Footer (Docked Flush to Bottom) */}
            <footer className="absolute bottom-0 left-0 right-0 z-50 flex flex-col pointer-events-none">
                {/* Thumbnail Panel */}
                <AnimatePresence>
                    {(settings?.navigation?.pageThumbnails ?? true) && showThumbnails && (
                        <motion.div
                            initial={{ opacity: 0, y: 15 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 15 }}
                            transition={{ duration: 0.2 }}
                            className="mx-3 flex flex-col shadow-2xl rounded-t-xl overflow-hidden bg-white border border-gray-200/50 border-b-0 max-h-[320px] pointer-events-auto"
                        >
                            <div
                                className="flex items-center justify-between px-4 py-2.5 shrink-0 relative"
                                style={{ backgroundColor: 'rgba(var(--dropdown-bg-rgb, 85, 85, 85), calc(0.2 + var(--dropdown-bg-opacity, 1) * 0.8))' }}
                            >
                                <span className="text-[12px] font-bold tracking-wide" style={{ color: getLayoutColorRgba('dropdown-text', '255, 255, 255', 1) }}>Thumbnails</span>
                                {/* Drag handle line in center */}
                                <div
                                    className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 w-4 h-0.5 rounded-full"
                                    style={{ backgroundColor: getLayoutColorRgba('dropdown-text', '255, 255, 255', 1), opacity: 0.5 }}
                                />

                                <button onClick={() => setShowThumbnails(false)} className="p-1 rounded-full hover:bg-white/10 transition-colors" style={{ color: getLayoutColorRgba('dropdown-text', '255, 255, 255', 1) }}>
                                    <Icon icon="lucide:x" className="w-4 h-4" />
                                </button>
                            </div>
                            <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-4 bg-white">
                                <div className="grid grid-cols-4 gap-3">
                                    {spreads.map((spread, idx) => {
                                        const isSelected = spread.indices.includes(currentPage);
                                        const accentColor = 'rgba(var(--dropdown-bg-rgb, 85, 85, 85), calc(0.2 + var(--dropdown-bg-opacity, 1) * 0.8))';
                                        return (
                                            <div
                                                key={idx}
                                                className={`bg-white rounded-md flex flex-col cursor-pointer transition-all p-1 border ${isSelected ? 'shadow-sm' : 'border-gray-100 hover:border-gray-200'}`}
                                                style={isSelected ? { borderColor: accentColor } : undefined}
                                                onClick={() => { onPageClick(spread.indices[0]); setShowThumbnails(false); }}
                                            >
                                                <div className="w-full h-[46px] rounded-[3px] overflow-hidden bg-gray-50 flex gap-[1px]">
                                                    {spread.pages.map((page, pIdx) => (
                                                        <div key={pIdx} className="flex-1 h-full relative overflow-hidden">
                                                            <PageThumbnail html={page.html || page.content} index={spread.indices[pIdx]} scale={0.08} />
                                                        </div>
                                                    ))}
                                                </div>
                                                <div className="flex justify-center mt-1.5">
                                                    <span className="text-[8px] font-bold" style={{ color: accentColor }}>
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

                <div className="flex flex-col gap-3 shadow-2xl px-4 pt-3.5 pb-5 backdrop-blur-xl border-t border-white/20 pointer-events-auto" style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', 0.95) }}>
                    {/* Icon Row */}
                    <div className="flex items-center justify-between px-1">
                        {(settings?.navigation?.tableOfContents !== false) && (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                                <button onClick={() => {
                                    const willShow = !localShowTOC;
                                    setLocalShowTOC(willShow);
                                    if (willShow) { setShowThumbnails(false); setLocalShowProfile(false); setShowSharePopup(false); setShowExportPopup(false); }
                                }} className="opacity-85 hover:opacity-100 transition-opacity active:scale-90" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="fluent:text-bullet-list-24-filled" className="w-6 h-6" />
                                </button>
                                {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>TOC</span>}
                            </div>
                        )}
                        {(settings?.navigation?.pageThumbnails !== false) && (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                                <button onClick={() => {
                                    const willShow = !showThumbnails;
                                    setShowThumbnails(willShow);
                                    if (willShow) { setLocalShowTOC(false); setLocalShowProfile(false); setShowSharePopup(false); setShowExportPopup(false); }
                                }} className="opacity-85 hover:opacity-100 transition-opacity active:scale-90" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="ph:squares-four-fill" className="w-6 h-6" />
                                </button>
                                {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Thumbnails</span>}
                            </div>
                        )}

                        {(settings?.interaction?.gallery !== false) && (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                                <button onClick={() => {
                                    if (props.setShowGalleryPopup) props.setShowGalleryPopup(true);
                                    setLocalShowTOC(false); setShowThumbnails(false); setLocalShowProfile(false); setShowSharePopup(false); setShowExportPopup(false);
                                }} className="opacity-85 hover:opacity-100 transition-opacity active:scale-90" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="clarity:image-gallery-solid" className="w-6 h-6" />
                                </button>
                                {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Gallery</span>}
                            </div>
                        )}
                        {(settings?.shareExport?.share !== false) && (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                                <button onClick={() => {
                                    if (handleShare) handleShare();
                                    else setShowSharePopup(true);
                                    setLocalShowTOC(false); setShowThumbnails(false); setLocalShowProfile(false); setShowExportPopup(false);
                                }} className="opacity-85 hover:opacity-100 transition-opacity active:scale-90" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="mage:share-fill" className="w-6 h-6" />
                                </button>
                                {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Share</span>}
                            </div>
                        )}
                        {(settings?.shareExport?.download !== false) && (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                                <button onClick={() => {
                                    handleDownload?.();
                                    setLocalShowTOC(false); setShowThumbnails(false); setLocalShowProfile(false); setShowSharePopup(false);
                                }} className="opacity-85 hover:opacity-100 transition-opacity active:scale-90" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="meteor-icons:download" className="w-6 h-6" />
                                </button>
                                {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Download</span>}
                            </div>
                        )}
                    </div>

                    {/* Progress Row */}
                    {showPageQuickAccess && (
                        <div className="px-1 mt-1">
                            <div className="relative w-full h-1.5 rounded-full overflow-hidden shadow-inner border border-white/10" style={{ backgroundColor: 'rgba(var(--toolbar-text-main-rgb, 255, 255, 255), calc(var(--toolbar-text-main-opacity, 1) * 0.25))' }}>
                                <div
                                    className="absolute left-0 top-0 h-full transition-all duration-300 rounded-full"
                                    style={{ width: `${((currentPage + 1) / pages?.length || 1) * 100}%`, backgroundColor: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}
                                />
                            </div>
                        </div>
                    )}

                    {/* Control Row */}
                    <div className="flex items-center justify-between px-1 mt-1">
                        {showSound ? (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                                <button onClick={() => {
                                    const willShow = !showSoundPopup;
                                    setShowSoundPopup(willShow);
                                    if (willShow) { setLocalShowTOC(false); setShowThumbnails(false); setLocalShowProfile(false); setShowSharePopup(false); setShowExportPopup(false); }
                                }} className="opacity-85 hover:opacity-100 transition-opacity active:scale-90" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="solar:music-notes-bold" className="w-7 h-7" />
                                </button>
                                {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Sound</span>}
                            </div>
                        ) : <div className="w-7" />}

                        <div className="flex items-center gap-8">
                            {showFirstLast && (
                                <div className="flex flex-col items-center justify-center gap-0.5">
                                    <button onClick={() => onPageClick(0)} className="hover:scale-110 active:scale-95 transition-all" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                        <Icon icon="ph:skip-back-bold" className="w-6 h-6" />
                                    </button>
                                    {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>First</span>}
                                </div>
                            )}
                            {showAutoFlip && (
                                <div className="flex flex-col items-center justify-center gap-0.5">
                                    <button 
                                        onClick={() => setIsPlaying(!isAutoFlipping)}
                                        className="w-10 h-10 rounded-full flex items-center justify-center shadow-lg hover:scale-110 active:scale-95 transition-all"
                                        style={{ backgroundColor: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1), color: getLayoutColorRgba('toolbar-bg', '85, 85, 85', 1) }}
                                    >
                                        <Icon icon={isAutoFlipping ? "fluent:pause-24-filled" : "fluent:play-24-filled"} className="w-6 h-6" />
                                    </button>
                                    {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>{isAutoFlipping ? 'Pause' : 'Play'}</span>}
                                </div>
                            )}
                            {showFirstLast && (
                                <div className="flex flex-col items-center justify-center gap-0.5">
                                    <button onClick={() => onPageClick(pages.length - 1)} className="hover:scale-110 active:scale-95 transition-all" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                        <Icon icon="ph:skip-forward-bold" className="w-6 h-6" />
                                    </button>
                                    {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Last</span>}
                                </div>
                            )}
                        </div>

                        {showFullscreen ? (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                                <button onClick={handleFullScreen} className="opacity-85 hover:opacity-100 transition-opacity active:scale-90" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>
                                    <Icon icon="lucide:fullscreen" className="w-6 h-6" />
                                </button>
                                {addTextBelowIcons && <span className="text-[9px] font-medium text-center whitespace-nowrap" style={{ fontFamily: textFont, color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255', 1) }}>Fullscreen</span>}
                            </div>
                        ) : <div className="w-6" />}
                    </div>
                </div>
            </footer>
            </div>
        </div>
    );
};

export default MobileLayout7;
