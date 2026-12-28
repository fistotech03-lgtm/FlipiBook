import React, { useState, useMemo } from 'react';
import { Icon } from '@iconify/react';
import TabletTableOfContentsPopup from './TabletTableOfContentsPopup';
import TabletProfilePopup from './TabletProfilePopup';
import ShareModal from '../../../ShareModal';
import BrandLogo from '../../common/BrandLogo';
import PageThumbnail from '../../common/PageThumbnail';
import useTabletThumbnailSize, { isPdfBook } from './useTabletThumbnailSize';

const hexToRgb = (hex) => {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return '255, 255, 255';
    const r = parseInt(hex.slice(1, 3), 16) || 0;
    const g = parseInt(hex.slice(3, 5), 16) || 0;
    const b = parseInt(hex.slice(5, 7), 16) || 0;
    return `${r}, ${g}, ${b}`;
};

const getLayoutColor = (id, defaultColor) =>
    `rgba(var(--${id}-rgb, ${hexToRgb(defaultColor)}), var(--${id}-opacity, 1))`;

const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
};

const SidebarButton = ({ icon, label, onClick, addTextBelowIcons = false, textFont }) => {
    const [showTooltip, setShowTooltip] = useState(false);
    return (
        <div className="relative flex flex-col items-center justify-center w-full">
            <button 
                onClick={onClick}
                onMouseEnter={() => setShowTooltip(true)}
                onMouseLeave={() => setShowTooltip(false)}
                className="flex flex-col items-center justify-center p-[0.5cqw] rounded-[0.5cqw] transition-colors hover:opacity-80 active:scale-95 group relative"
            >
                <Icon icon={icon} className="w-[2cqw] h-[2cqw]" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }} />
                {addTextBelowIcons && (
                    <span 
                        className="text-[0.9cqw] font-semibold leading-tight mt-[0.3cqw] whitespace-nowrap"
                        style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), fontFamily: textFont }}
                    >
                        {label}
                    </span>
                )}
            </button>
            {showTooltip && !addTextBelowIcons && (
                <div
                    className="absolute left-full ml-[0.8cqw] top-1/2 -translate-y-1/2 whitespace-nowrap pointer-events-none z-[9999]"
                    style={{
                        background: 'rgba(25, 25, 28, 0.78)',
                        backdropFilter: 'blur(24px)',
                        WebkitBackdropFilter: 'blur(24px)',
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        color: '#ffffff',
                        padding: '0.35cqw 0.75cqw',
                        borderRadius: '0.4cqw',
                        fontSize: '0.95cqw',
                        fontWeight: 500,
                        fontFamily: textFont,
                        boxShadow: '0 6px 20px rgba(0, 0, 0, 0.35)',
                    }}
                >
                    {label}
                    {/* Arrow seamless connector pointing left */}
                    <div
                        className="absolute right-full top-1/2 -translate-y-1/2 w-0 h-0"
                        style={{
                            borderTop: '0.35cqw solid transparent',
                            borderBottom: '0.35cqw solid transparent',
                            borderRight: '0.4cqw solid rgba(25, 25, 28, 0.78)',
                        }}
                    />
                </div>
            )}
        </div>
    );
};

const TabletLayout4 = ({
    children,
    settings,
    bookName,
    searchQuery,
    setSearchQuery,
    handleQuickSearch,
    setShowThumbnailBarMemo,
    setShowTOCMemo,
    setShowProfilePopup,
    showProfilePopup,
    logoSettings,
    logoObjectFit,
    logoCropStyle,
    currentPage,
    pagesCount,
    pages,
    bookRef,
    showThumbnailBar,
    currentZoom = 1,
    setCurrentZoom,
    handleZoomIn,
    handleZoomOut,
    resetZoom,
    maxZoom = 2,
    onPageClick,
    handleShare,
    handleDownload,
    handleFullScreen,
    isFullscreen,
    isMuted,
    showSoundPopup,
    setShowSoundPopupMemo,
    profileSettings,
    setShowGalleryPopupMemo,
    showGalleryPopup,
    showTOC,
    backgroundStyle,
    showExportPopup,
    setShowExportPopupMemo,
    offset = 0,
    currentBook,
    activeLayout,
    layoutColors,
    isAutoFlipping,
    setIsPlaying
}) => {
    const { containerRef: tabletContainerRef, pageWidth, pageHeight, isLandscapeBook, getSpreadMetrics } = useTabletThumbnailSize(children);
    const isPdfProject = isPdfBook({ currentBook, settings, pages });
    const textFont = settings?.navigation?.addTextToIconsSettings?.font || settings?.addTextToIconsSettings?.font || settings?.toolbar?.textProperties?.font || 'Arial';
    const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');
    const [isShareOpen, setIsShareOpen] = useState(false);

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

    const handleSearchKeyDown = (e) => {
        if (e.key === 'Enter') {
            setSearchQuery(localSearchQuery);
            handleQuickSearch(localSearchQuery);
        }
    };

    const handleContactClick = (e, contact) => {
        e.stopPropagation();
        const value = contact.value?.trim();
        if (!value) return;

        const isEmail = contact.type === 'email' || value.includes('@');
        const isPhone = contact.type === 'phone' || /^[+\d\s-]+$/.test(value);

        if (isEmail) {
            if (value.startsWith('mailto:')) {
                window.location.href = value;
            } else {
                window.location.href = `mailto:${value}`;
            }
        }
        else if (isPhone) {
            window.location.href = `tel:${value}`;
        }
        else {
            const url = value.startsWith('http') ? value : `https://${value}`;
            window.open(url, '_blank', 'noopener,noreferrer');
        }
    };

    return (
        <div ref={tabletContainerRef} className="flex flex-col w-full h-full min-h-0 overflow-hidden font-sans relative" style={{ ...backgroundStyle, backgroundColor: 'transparent', containerType: 'size' }}>
            
            {/* Top Navigation Bar */}
            <div 
                className="flex items-center justify-between px-[2cqw] py-[0.5cqh] shrink-0 w-full z-50 shadow-md h-[7cqh]" 
                style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}
            >
                <div className="flex items-center w-[25cqw]">
                    <BrandLogo
                        logoSettings={logoSettings}
                        logoObjectFit={logoObjectFit}
                        logoCropStyle={logoCropStyle}
                        settings={settings}
                        isTablet={true}
                    />
                </div>

                <div className="flex-1 text-center truncate px-[2cqw]">
                    <span className="text-[2cqw] font-medium truncate" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                        {/* bookName hidden */}
                    </span>
                </div>

                <div className="flex items-center justify-end w-[20cqw]">
                    {(settings?.interaction?.search ?? true) && !isPdfProject && (
                        <div
                            className="flex items-center px-[1cqw] py-[0.4cqh] rounded-[0.5cqw] shadow-inner w-full border"
                            style={{
                                backgroundColor: getLayoutColor('search-bg-v2', '#E0E3F5'),
                                borderColor: getLayoutColorAlpha('search-text-v1', '85, 85, 85', 0.2)
                            }}
                        >
                            <Icon icon="lucide:search" className="w-[1.6cqw] h-[1.6cqw] shrink-0" style={{ color: getLayoutColor('search-text-v1', '#555555') }} />
                            <input
                                type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                value={localSearchQuery}
                                onChange={(e) => setLocalSearchQuery(e.target.value)}
                                onKeyDown={handleSearchKeyDown}
                                placeholder="Quick Search..."
                                className="bg-transparent border-0 outline-none ml-[0.8cqw] w-full text-[1.5cqw] font-medium placeholder:text-current placeholder:opacity-70"
                                style={{ color: getLayoutColor('search-text-v1', '#555555') }}
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 flex flex-row min-h-0 relative overflow-hidden">
                
                {/* Left Sidebar */}
                <div 
                    className="w-[6cqw] flex flex-col items-center justify-evenly py-[4cqh] shrink-0 shadow-lg z-40"
                    style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}
                >
                    {(settings?.navigation?.tableOfContents ?? true) && (
                        <SidebarButton 
                            icon="fluent:text-bullet-list-24-filled" 
                            label="TOC" 
                            onClick={() => setShowTOCMemo(!showTOC)} 
                            addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                            textFont={textFont}
                        />
                    )}
                    
                    {(settings?.navigation?.pageThumbnails ?? true) && (
                        <SidebarButton 
                            icon="ph:squares-four-fill" 
                            label="Thumbnails" 
                            onClick={() => setShowThumbnailBarMemo(true)} 
                            addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                            textFont={textFont}
                        />
                    )}
                    
                    {(settings?.toolbar?.gallery ?? settings?.interaction?.gallery ?? true) && (
                        <SidebarButton 
                            icon="clarity:image-gallery-solid" 
                            label="Gallery" 
                            onClick={() => setShowGalleryPopupMemo(true)} 
                            addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                            textFont={textFont}
                        />
                    )}
                    
                    {(settings?.audio?.backgroundAudio ?? settings?.audio?.audio ?? settings?.media?.backgroundAudio ?? settings?.media?.audio ?? true) && (
                        <SidebarButton 
                            icon={isMuted ? "solar:music-notes-bold-duotone" : "solar:music-notes-bold"} 
                            label="Sound" 
                            onClick={(e) => { e.stopPropagation(); setShowSoundPopupMemo?.(!showSoundPopup); }} 
                            addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                            textFont={textFont}
                        />
                    )}
                    
                    {(settings?.interaction?.share ?? settings?.shareExport?.share ?? true) && (
                        <SidebarButton 
                            icon="mage:share-fill" 
                            label="Share" 
                            onClick={() => {
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                setShowGalleryPopupMemo?.(false);
                                setShowSoundPopupMemo?.(false);
                                setShowProfilePopup?.(false);
                                setShowExportPopupMemo?.(false);
                                if (handleShare) handleShare(() => setIsShareOpen(true));
                                else setIsShareOpen(true);
                            }} 
                            addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                            textFont={textFont}
                        />
                    )}
                    
                    {(settings?.interaction?.download ?? settings?.shareExport?.download ?? true) && (
                        <SidebarButton 
                            icon="meteor-icons:download" 
                            label="Download" 
                            onClick={() => {
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                setShowGalleryPopupMemo?.(false);
                                setShowSoundPopupMemo?.(false);
                                setShowProfilePopup?.(false);
                                setShowExportPopupMemo?.(false);
                                handleDownload?.();
                            }} 
                            addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                            textFont={textFont}
                        />
                    )}
                    
                    {(settings?.interaction?.fullScreen ?? settings?.viewing?.fullScreen ?? true) && (
                        <SidebarButton 
                            icon={isFullscreen ? "mingcute:fullscreen-exit-fill" : "lucide:fullscreen"} 
                            label="Fullscreen" 
                            onClick={handleFullScreen} 
                            addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                            textFont={textFont}
                        />
                    )}
                </div>

                {/* Main Content Area */}
                <div className="flex-1 flex items-center justify-center relative p-[4cqw] overflow-hidden">
                    {showTOC && (
                        <TabletTableOfContentsPopup
                            onClose={() => setShowTOCMemo(false)}
                            onNavigate={onPageClick}
                            settings={settings}
                            variant="layout4"
                            layoutColors={layoutColors}
                        />
                    )}
                    
                    {/* Thumbnail Popup Drawer */}
                    {showThumbnailBar && (
                        <div 
                            className={`absolute left-0 top-0 bottom-0 ${isLandscapeBook ? 'w-[28cqw]' : 'w-[25cqw]'} shadow-[4px_0_24px_rgba(0,0,0,0.15)] flex flex-col pointer-events-auto z-40`}
                            style={{ backgroundColor: getLayoutColor('dropdown-bg', '#FFFFFF') }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-center justify-between p-[2cqw] pb-[1cqw]">
                                <h2 className="text-[1.8cqw] font-bold" style={{ color: getLayoutColor('dropdown-text', '#555555') }}>Thumbnail</h2>
                                <button onClick={() => setShowThumbnailBarMemo(false)} className="transition-colors hover:opacity-70" style={{ color: getLayoutColor('dropdown-text', '#555555') }}>
                                    <Icon icon="lucide:x" className="w-[2cqw] h-[2cqw]" />
                                </button>
                            </div>
                            <div className="h-[1px] w-full mb-[1cqw]" style={{ backgroundColor: getLayoutColor('dropdown-text', '#555555'), opacity: 0.1 }}></div>

                            <div className="flex-1 overflow-y-auto px-[2cqw] pb-[2cqw]" style={{ scrollbarWidth: 'thin', scrollbarColor: 'darkgray transparent' }}>
                                <div className="flex flex-col gap-[2cqw]">
                                    {spreads.map((spread, idx) => {
                                        const isActive = spread.indices.includes(currentPage - 1);
                                        const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                                            baseHeightCqw: 13.5,
                                            maxSpreadWidthCqw: isLandscapeBook ? 22 : 18,
                                            pagesInSpread: spread.pages.length
                                        });
                                        return (
                                            <div 
                                                key={idx}
                                                className="flex flex-col items-center cursor-pointer transition-transform hover:scale-[1.03]"
                                                onClick={() => {
                                                    setShowThumbnailBarMemo(false);
                                                    if (bookRef?.current?.pageFlip) {
                                                        bookRef.current.pageFlip().turnToPage(spread.indices[0]);
                                                    } else if (onPageClick) {
                                                        onPageClick(spread.indices[0]);
                                                    }
                                                }}
                                            >
                                                <div
                                                    className={`relative overflow-hidden border rounded-[0.4cqw] p-[0.3cqw] ${isActive ? 'shadow-lg' : 'shadow-md'}`}
                                                    style={{
                                                        width: `${totalWidthCqw + 0.6}cqw`,
                                                        height: `${heightCqw + 0.6}cqw`,
                                                        backgroundColor: getLayoutColor('thumbnail-outer-v2', '#FFFFFF'),
                                                        borderColor: isActive ? getLayoutColor('dropdown-text', '#555555') : 'rgba(0,0,0,0.1)'
                                                    }}
                                                >
                                                    <div className="flex w-full h-full gap-0 justify-center bg-white">
                                                        {spread.pages.map((page, pIdx) => (
                                                            <div key={pIdx} className={`flex-1 ${spread.pages.length > 1 ? 'max-w-[50%] border-r border-gray-200/80 last:border-r-0' : 'max-w-full'} h-full relative overflow-hidden flex items-center justify-center bg-white`}>
                                                                <PageThumbnail html={page.html || page.content} index={spread.indices[pIdx]} scale={scale} baseWidth={pageWidth} baseHeight={pageHeight} />
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                                <span className={`mt-[1cqw] text-[1.4cqw] ${isActive ? 'font-bold' : 'font-medium'}`} style={{ color: getLayoutColor('dropdown-text', '#555555') }}>
                                                    {spread.label}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Profile Popup Drawer */}
                    {showProfilePopup && (
                        <TabletProfilePopup 
                            activeLayout={4}
                            profileSettings={profileSettings}
                            layoutColors={settings?.layoutColors}
                            handleContactClick={handleContactClick}
                            fallbackText="#555555"
                            onClose={() => setShowProfilePopup(false)}
                        />
                    )}

                    {/* The Page Preview Area (Simplified for Layout) */}
                    {/* Left Navigation Arrow */}
                    {(settings?.navigation?.nextPrevButtons ?? true) && (
                        <button 
                            onClick={() => bookRef?.current?.pageFlip()?.flipPrev()}
                            className={`absolute left-[4cqw] w-[4cqw] h-[4cqw] rounded-full flex items-center justify-center transition-all z-10 shadow-lg ${currentPage === 0 ? 'opacity-40 cursor-not-allowed' : 'opacity-100 hover:scale-105 cursor-pointer'}`}
                            style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}
                            disabled={currentPage === 0}
                        >
                            <Icon icon="mdi:chevron-left" className="w-[2.5cqw] h-[2.5cqw]" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }} />
                        </button>
                    )}
                    
                    {/* The Actual Book Content */}
                    <div 
                        className="relative flex items-center justify-center shrink-0 z-20"
                        style={{ translate: `${offset}px 0`, transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.5s ease-out', transformOrigin: 'center center' }}
                    >
                         {children}
                    </div>

                    {/* Right Navigation Arrow */}
                    {(settings?.navigation?.nextPrevButtons ?? true) && (
                        <button 
                            onClick={() => bookRef?.current?.pageFlip()?.flipNext()}
                            className={`absolute right-[4cqw] w-[4cqw] h-[4cqw] rounded-full flex items-center justify-center transition-all z-10 shadow-lg ${currentPage >= pagesCount - 1 ? 'opacity-40 cursor-not-allowed' : 'opacity-100 hover:scale-105 cursor-pointer'}`}
                            style={{ backgroundColor: getLayoutColor('toolbar-bg', '#555555') }}
                            disabled={currentPage >= pagesCount - 1}
                        >
                            <Icon icon="mdi:chevron-right" className="w-[2.5cqw] h-[2.5cqw]" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }} />
                        </button>
                    )}
                </div>
            </div>

            {/* Bottom Toolbar */}
            <div 
                className="flex items-center justify-between px-[2cqw] py-[0.5cqh] shrink-0 w-full z-50 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)] h-[7cqh]"
                style={{ backgroundColor: getLayoutColor('bottom-toolbar-bg', getLayoutColor('toolbar-bg', '#555555')) }}
            >
                <div className="flex items-center gap-[2cqw] w-[15cqw] ml-[4cqw]">
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick(0)} className="transition-colors hover:opacity-80" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}>
                            <Icon icon="mdi:skip-previous-outline" className="w-[3cqw] h-[3cqw]" />
                        </button>
                    )}
                    {(settings?.media?.autoFlip ?? true) && (
                        <button onClick={() => setIsPlaying?.(!isAutoFlipping)} className="transition-colors hover:opacity-80" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}>
                            <Icon icon={isAutoFlipping ? "mdi:pause" : "mdi:play"} className="w-[3cqw] h-[3cqw]" />
                        </button>
                    )}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick(pagesCount - 1)} className="transition-colors hover:opacity-80" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF') }}>
                            <Icon icon="mdi:skip-next-outline" className="w-[3cqw] h-[3cqw]" />
                        </button>
                    )}
                </div>
                
                <div className="flex-1 flex items-center justify-start ml-[2cqw]">
                    <div className="w-full max-w-[50cqw] h-[2px] relative rounded-full" style={{ backgroundColor: getLayoutColorAlpha('toolbar-icon', '255,255,255', 0.3) }}>
                        <div 
                            className="absolute left-0 top-0 h-full rounded-full" 
                            style={{ width: `${pagesCount > 1 ? (currentPage / (pagesCount - 1)) * 100 : 0}%`, backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                        ></div>
                    </div>
                </div>

                {(settings?.viewing?.zoom ?? settings?.toolbar?.zoom ?? true) && (() => {
                    const effectiveMaxZoom = Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2));
                    return (
                    <div className="flex items-center justify-end w-[25cqw]">
                        <div
                            className="flex items-center rounded-[0.55cqw] overflow-hidden border"
                            style={{
                                backgroundColor: getLayoutColor('search-bg-v2', '#E5E7EB'),
                                color: getLayoutColor('search-text-v1', '#555555'),
                                borderColor: getLayoutColorAlpha('search-text-v1', '85, 85, 85', 0.2)
                            }}
                        >
                            <button 
                                onClick={() => handleZoomOut ? handleZoomOut() : setCurrentZoom?.(Math.max(0.5, Math.round(((currentZoom || 1) - 0.1) * 100) / 100))} 
                                className="px-[0.55cqw] py-[0.35cqw] transition-colors hover:opacity-80 relative group"
                            >
                                <Icon icon="lucide:zoom-out" className="w-[1.4cqw] h-[1.4cqw]" />
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Zoom Out
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                            <span className="text-[1.2cqw] font-medium px-[0.6cqw]">
                                {Math.round((currentZoom || 1) * 100)}%
                            </span>
                            <button 
                                onClick={() => handleZoomIn ? handleZoomIn() : setCurrentZoom?.(Math.min(effectiveMaxZoom, Math.round(((currentZoom || 1) + 0.1) * 100) / 100))}
                                className="px-[0.55cqw] py-[0.35cqw] transition-colors hover:opacity-80 relative group"
                            >
                                <Icon icon="lucide:zoom-in" className="w-[1.4cqw] h-[1.4cqw]" />
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Zoom In
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                            <button 
                                onClick={() => resetZoom ? resetZoom() : setCurrentZoom?.(1)}
                                className="px-[0.75cqw] py-[0.35cqw] text-[1.15cqw] transition-colors font-medium relative group"
                                style={{ borderLeft: `1px solid ${getLayoutColorAlpha('search-text-v1', '85,85,85', 0.2)}` }}
                            >
                                Reset
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Reset
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                        </div>
                    </div>
                    );
                })()}
            </div>
            
            {/* Page Number absolute positioned on canvas as shown in screenshot */}
            {(settings?.navigation?.pageQuickAccess ?? true) && (
                <div className="absolute left-[10cqw] bottom-[10cqh] z-20 pointer-events-none">
                    <div className="px-[2cqw] py-[1cqh] rounded-[1cqw] text-[1.8cqw] font-semibold" style={{ backgroundColor: getLayoutColorAlpha('page-number-bg', '0,0,0', 0.1), color: getLayoutColor('page-number-text', '#555555'), backdropFilter: 'blur(8px)' }}>
                        Page {currentPage + 1} / {pagesCount}
                    </div>
                </div>
            )}
            
            
            <div id="tablet-sound-portal" className="absolute inset-0 z-50 pointer-events-none"></div>
            <div id="tablet-download-portal" className="absolute inset-0 z-50 pointer-events-none"></div>

            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                isTabletLayout={true}
                currentBook={currentBook || settings}
                activeLayout={activeLayout || '4'}
            />
        </div>
    );
};

export default TabletLayout4;
