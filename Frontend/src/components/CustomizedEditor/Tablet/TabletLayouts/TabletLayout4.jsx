import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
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

    const totalPages = Array.isArray(pages) ? pages.length : pagesCount || 12;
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

    const scrollRef = useRef(null);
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

    const getProgressInfoFromClientX = useCallback((clientX) => {
        if (!progressRef.current || !Array.isArray(pages) || pages.length <= 1 || spreads.length === 0) return null;
        const rect = progressRef.current.getBoundingClientRect();
        const x = clientX - rect.left;
        const boundedX = Math.max(0, Math.min(x, rect.width));
        const percentage = rect.width > 0 ? boundedX / rect.width : 0;
        const targetIdx = Math.round(percentage * (pages.length - 1));
        const activeSpread = spreads.find(s => s.indices.includes(targetIdx)) || spreads[0];
        return { boundedX, percentage, targetIdx, activeSpread, rectWidth: rect.width };
    }, [pages, spreads]);

    const scheduleProgressHover = useCallback((clientX) => {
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
    }, [getProgressInfoFromClientX]);

    const hideProgressHover = useCallback(() => {
        if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
        isScrubbingRef.current = false;
        setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
    }, []);

    const handleProgressClick = (e) => {
        if (skipNextClickRef.current) {
            skipNextClickRef.current = false;
            return;
        }
        const info = getProgressInfoFromClientX(e.clientX);
        if (!info) return;
        if (onPageClick) onPageClick(info.targetIdx);
        else bookRef?.current?.pageFlip()?.turnToPage(info.targetIdx);
    };

    useEffect(() => {
        if (showThumbnailBar && scrollRef.current) {
            const activeElem = scrollRef.current.querySelector('.active-thumbnail');
            if (activeElem) {
                activeElem.scrollIntoView({ behavior: 'auto', block: 'nearest' });
            }
        }
    }, [currentPage, showThumbnailBar]);

    useEffect(() => {
        if (!showThumbnailBar || !progressHover.visible || !progressHover.spread || !scrollRef.current) return;
        const hoveredSpreadIdx = spreads.findIndex(s => s.indices[0] === progressHover.spread.indices[0]);
        if (hoveredSpreadIdx < 0) return;
        const hoveredElem = scrollRef.current.querySelector(`[data-index="${hoveredSpreadIdx}"]`);
        if (hoveredElem) {
            hoveredElem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [showThumbnailBar, progressHover.visible, progressHover.spread, spreads]);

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
                            onClick={() => {
                                if (!showThumbnailBar) {
                                    if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
                                    setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
                                }
                                setShowThumbnailBarMemo(!showThumbnailBar);
                            }} 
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

                            <div ref={scrollRef} className="flex-1 overflow-y-auto px-[1.5cqw] py-[1.5cqw] scroll-py-[1.5cqw]" style={{ scrollbarWidth: 'thin', scrollbarColor: 'darkgray transparent' }}>
                                <div className="flex flex-col items-center gap-[1.5cqw]">
                                    {(() => {
                                        const hasDoubleSpread = spreads.some(s => s.pages.length > 1);
                                        const { totalWidthCqw: uniformWidthCqw } = getSpreadMetrics({
                                            baseHeightCqw: 13.5,
                                            maxSpreadWidthCqw: isLandscapeBook ? 22 : 18,
                                            pagesInSpread: hasDoubleSpread ? 2 : 1
                                        });
                                        return spreads.map((spread, idx) => {
                                        const isActive = spread.indices.includes(currentPage);
                                        const isProgressHovered = Boolean(
                                            progressHover.visible &&
                                            progressHover.spread &&
                                            progressHover.spread.indices[0] === spread.indices[0]
                                        );
                                        const isHighlighted = isActive || isProgressHovered;
                                        const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                                            baseHeightCqw: 13.5,
                                            maxSpreadWidthCqw: isLandscapeBook ? 22 : 18,
                                            pagesInSpread: spread.pages.length
                                        });
                                        return (
                                            <div 
                                                key={idx}
                                                data-index={idx}
                                                className={`flex flex-col items-center cursor-pointer transition-all duration-200 rounded-[0.8cqw] py-[0.8cqw] px-[0.8cqw] ${isActive ? 'active-thumbnail' : ''}`}
                                                style={{
                                                    width: `${uniformWidthCqw + 2.2}cqw`,
                                                    backgroundColor: isProgressHovered
                                                        ? getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.25)
                                                        : isActive
                                                            ? getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.14)
                                                            : 'transparent',
                                                    boxShadow: isProgressHovered
                                                        ? `0 0 0 1.5px ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.85)}`
                                                        : 'none',
                                                    transform: isProgressHovered ? 'scale(1.03)' : isActive ? 'scale(1.01)' : 'scale(1)'
                                                }}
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
                                                    className={`relative bg-white overflow-hidden border rounded-[0.4cqw] p-[0.25cqw] ${isHighlighted ? 'shadow-lg' : 'shadow-md'}`}
                                                    style={{
                                                        width: `${totalWidthCqw + 0.5}cqw`,
                                                        height: `${heightCqw + 0.5}cqw`,
                                                        borderColor: 'rgba(0,0,0,0.12)'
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
                                                <span
                                                    className={`mt-[0.8cqw] text-[1.4cqw] ${isHighlighted ? 'font-bold' : 'font-medium'}`}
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
                
                <div className="flex-1 flex items-center justify-start ml-[2cqw] h-full">
                    <div
                        ref={progressRef}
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
                                if (onPageClick) onPageClick(info.targetIdx);
                                else bookRef?.current?.pageFlip()?.turnToPage(info.targetIdx);
                            }
                        }}
                        onPointerCancel={hideProgressHover}
                        onPointerLeave={(e) => {
                            if (e.pointerType === 'mouse' || !isScrubbingRef.current) {
                                hideProgressHover();
                            }
                        }}
                        style={{ touchAction: 'none' }}
                        className="w-full max-w-[50cqw] h-full relative group cursor-pointer flex items-center"
                    >
                        <div
                            className="w-full h-[0.3cqw] min-h-[2px] relative rounded-full overflow-hidden"
                            style={{ backgroundColor: getLayoutColorAlpha('toolbar-icon', '255,255,255', 0.3) }}
                        >
                            <div
                                className="absolute left-0 top-0 h-full rounded-full transition-all duration-300"
                                style={{ width: `${progressPercentage}%`, backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF') }}
                            />
                        </div>

                        {/* Hover Pagination Box */}
                        <AnimatePresence>
                            {!showThumbnailBar && progressHover.visible && progressHover.spread && (() => {
                                const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                                    baseHeightCqw: 6.5,
                                    maxSpreadWidthCqw: 19,
                                    pagesInSpread: progressHover.spread.pages.length
                                });
                                const { totalWidthCqw: doubleWidthCqw } = getSpreadMetrics({
                                    baseHeightCqw: 6.5,
                                    maxSpreadWidthCqw: 19,
                                    pagesInSpread: 2
                                });

                                return (
                                    <motion.div
                                        initial={{ opacity: 0, scale: 0.9, y: 5 }}
                                        animate={{ opacity: 1, scale: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.9, y: 5 }}
                                        transition={{ duration: 0.15, ease: "easeOut" }}
                                        className="absolute z-[100] bottom-[calc(100%+1.2cqw)] pointer-events-none"
                                        style={{ left: `${progressHover.percentage * 100}%` }}
                                    >
                                        <div
                                            className="absolute bottom-0 flex flex-col items-center p-[0.8cqw] rounded-[1cqw] shadow-2xl"
                                            style={{
                                                backgroundColor: getLayoutColor('dropdown-bg', '#FFFFFF'),
                                                border: `1px solid ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.2)}`,
                                                transform: 'translateX(-50%)'
                                            }}
                                        >
                                            <div
                                                className="flex items-center justify-center mb-[0.4cqw]"
                                                style={{ width: `${doubleWidthCqw}cqw`, height: `${heightCqw}cqw` }}
                                            >
                                                <div
                                                    className="overflow-hidden transition-all bg-white relative rounded-[0.3cqw]"
                                                    style={{
                                                        width: `${totalWidthCqw}cqw`,
                                                        height: `${heightCqw}cqw`,
                                                        border: `1px solid ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.35)}`,
                                                        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.12)'
                                                    }}
                                                >
                                                    <div className="flex w-full h-full gap-0 bg-gray-200 justify-center">
                                                        {progressHover.spread.pages.map((page, pIdx) => (
                                                            <div
                                                                key={`${progressHover.spread.indices[0]}-${pIdx}`}
                                                                className={`flex-1 ${progressHover.spread.pages.length > 1 ? 'max-w-[50%]' : 'max-w-full'} bg-white overflow-hidden relative flex items-center justify-center`}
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
                                                className="w-full rounded-full mb-[0.3cqw]"
                                                style={{
                                                    height: '0.15cqw',
                                                    minHeight: '1px',
                                                    backgroundColor: getLayoutColor('dropdown-text', '#555555')
                                                }}
                                            />

                                            <span
                                                className="font-semibold whitespace-nowrap text-[1.1cqw]"
                                                style={{ color: getLayoutColor('dropdown-text', '#555555') }}
                                            >
                                                {progressHover.spread.label}
                                            </span>

                                            {/* Arrow fixed at center of popup */}
                                            <div
                                                className="absolute top-full w-0 h-0 border-solid border-l-transparent border-r-transparent border-l-[0.7cqw] border-r-[0.7cqw] border-t-[1cqw]"
                                                style={{
                                                    borderTopColor: getLayoutColor('dropdown-bg', '#FFFFFF'),
                                                    left: '50%',
                                                    transform: 'translateX(-50%)',
                                                    filter: 'drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.16))'
                                                }}
                                            />
                                        </div>
                                    </motion.div>
                                );
                            })()}
                        </AnimatePresence>
                    </div>
                </div>

                {(settings?.viewing?.zoom ?? settings?.toolbar?.zoom ?? true) && (() => {
                    const effectiveMaxZoom = Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2));
                    return (
                    <div className="flex items-center justify-end w-[25cqw]">
                        <div
                            className="flex items-center rounded-[0.55cqw] overflow-hidden border"
                            style={{
                                backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.14),
                                color: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                borderColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.25)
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
                                style={{
                                    backgroundColor: getLayoutColor('toolbar-bg', '#555555'),
                                    color: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                    borderLeft: `1px solid ${getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.25)}`
                                }}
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
