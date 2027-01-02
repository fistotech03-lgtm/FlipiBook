import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { Icon } from '@iconify/react';
import ShareModal from '../../../ShareModal';
import TabletTableOfContentsPopup from './TabletTableOfContentsPopup';
import TabletGalleryPopup from './TabletGalleryPopup';
import { AnimatePresence, motion } from 'framer-motion';
import BrandLogo from '../../common/BrandLogo';
import PageThumbnail from '../../common/PageThumbnail';
import useTabletThumbnailSize, { isPdfBook } from './useTabletThumbnailSize';

const getLayoutColor = (id, defaultColor) => `var(--${id}, ${defaultColor})`;

const getLayoutColorRgba = (id, defaultRgb, minAlpha = 0, alphaMultiplier = 1) => {
    const cssAlpha = minAlpha > 0
        ? `calc((${minAlpha} + var(--${id}-opacity, 1) * ${1 - minAlpha}) * ${alphaMultiplier})`
        : (alphaMultiplier !== 1 ? `calc(var(--${id}-opacity, 1) * ${alphaMultiplier})` : `var(--${id}-opacity, 1)`);
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${cssAlpha})`;
};

const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
};


const TabletLayout7 = ({
    children,
    bookRef,
    currentPage = 0,
    pages,
    offset = 0,
    bookName,
    onPageClick,
    zoom = 1,
    currentZoom = 1,
    setCurrentZoom,
    handleZoomIn,
    handleZoomOut,
    resetZoom,
    maxZoom = 2,
    twoClickToZoom = false,
    zoomPan = { x: 0, y: 0 },
    setZoomPan,
    currentBook,
    activeLayout,
    settings,
    logoSettings,
    layoutColors,
    showSoundPopup,
    setShowSoundPopupMemo,
    setShowProfilePopup,
    setShowTOCMemo,
    setShowThumbnailBarMemo,
    showGalleryPopup,
    setShowGalleryPopupMemo,
    handleShare,
    handleDownload,
    handleFullScreen,
    isAutoFlipping,
    setIsPlaying,
    searchQuery,
    setSearchQuery,
    handleQuickSearch
}) => {
    const { containerRef: tabletContainerRef, pageWidth, pageHeight, isLandscapeBook, getSpreadMetrics } = useTabletThumbnailSize(children);
    const isPdfProject = isPdfBook({ currentBook, settings, pages });
    const textFont = settings?.navigation?.addTextToIconsSettings?.font || settings?.addTextToIconsSettings?.font || settings?.toolbar?.textProperties?.font || 'Arial';
    const [isShareOpen, setIsShareOpen] = useState(false);
    const [showTOC, setShowTOC] = useState(false);

    useEffect(() => {
        if (settings?.navigation?.tableOfContents === false) {
            setShowTOC(false);
        }
    }, [settings?.navigation?.tableOfContents]);

    const [showThumbnails, setShowThumbnails] = useState(false);
    const [showGallery, setShowGallery] = useState(false);
    const [isAutoPlaying, setIsAutoPlaying] = useState(false);
    const [pageInputValue, setPageInputValue] = useState(String(currentPage + 1));
    const progressRef = useRef(null);
    const progressHoverRef = useRef(null);
    const isScrubbingRef = useRef(false);
    const skipNextClickRef = useRef(false);
    const thumbScrollRef = useRef(null);
    const [progressHover, setProgressHover] = useState({
        visible: false,
        x: 0,
        percentage: 0,
        pageIndex: 0,
        spread: null,
        rectWidth: 0,
        containerWidth: 0
    });

    const pagesCount = pages ? (Array.isArray(pages) ? pages.length : pages) : 12;

    const spreads = useMemo(() => {
        const result = [];
        if (pages && Array.isArray(pages) && pages.length > 0) {
            result.push({ pages: [pages[0]], indices: [0], label: 'Page 1' });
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
        setPageInputValue(String(currentPage + 1));
    }, [currentPage]);

    useEffect(() => {
        let interval;
        if (isAutoPlaying) {
            interval = setInterval(() => {
                if (bookRef?.current?.pageFlip) {
                    // Stop playing if we reach the end
                    if (currentPage >= pagesCount - 1) {
                        setIsAutoPlaying(false);
                    } else {
                        bookRef.current.pageFlip().flipNext();
                    }
                }
            }, 3000);
        }
        return () => clearInterval(interval);
    }, [isAutoPlaying, currentPage, pagesCount, bookRef]);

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

    const getProgressInfoFromClientX = useCallback((clientX) => {
        if (!progressRef.current || pagesCount <= 1 || spreads.length === 0) return null;
        const rect = progressRef.current.getBoundingClientRect();
        const x = clientX - rect.left;
        const boundedX = Math.max(0, Math.min(x, rect.width));
        const percentage = rect.width > 0 ? boundedX / rect.width : 0;
        const targetIdx = Math.round(percentage * (pagesCount - 1));
        const activeSpread = spreads.find(s => s.indices.includes(targetIdx)) || spreads[0];
        const containerWidth = tabletContainerRef.current?.clientWidth || rect.width;
        return { boundedX, percentage, targetIdx, activeSpread, rectWidth: rect.width, containerWidth };
    }, [pagesCount, spreads, tabletContainerRef]);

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
                rectWidth: info.rectWidth,
                containerWidth: info.containerWidth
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
        if (!showThumbnails || !thumbScrollRef.current) return;
        const activeSpreadIdx = spreads.findIndex(s => s.indices.includes(currentPage));
        if (activeSpreadIdx < 0) return;
        const activeEl = thumbScrollRef.current.querySelector(`[data-thumb-index="${activeSpreadIdx}"]`);
        if (activeEl) {
            activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
    }, [showThumbnails, currentPage, spreads]);

    useEffect(() => {
        if (!showThumbnails || !progressHover.visible || !progressHover.spread || !thumbScrollRef.current) return;
        const hoveredSpreadIdx = spreads.findIndex(s => s.indices[0] === progressHover.spread.indices[0]);
        if (hoveredSpreadIdx < 0) return;
        const hoveredEl = thumbScrollRef.current.querySelector(`[data-thumb-index="${hoveredSpreadIdx}"]`);
        if (hoveredEl) {
            hoveredEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [showThumbnails, progressHover.visible, progressHover.spread, spreads]);

    return (
        <div ref={tabletContainerRef} className="relative w-full h-full flex flex-col font-sans overflow-hidden " style={{ containerType: 'inline-size' }}>
            <div id="tablet-download-portal" className="absolute inset-0 z-[60] pointer-events-none"></div>

            {/* Top Bar - Floating/Transparent */}
            <div className="absolute top-[2cqw] left-0 w-full px-[3cqw] flex items-center justify-between z-20 pointer-events-none">

                {/* Left Controls (Search & Zoom) */}
                <div className="pointer-events-auto flex items-center gap-[1cqw]">
                    {/* Search Bar */}
                    {(settings?.interaction?.search ?? true) && !isPdfProject && (
                        <div
                            className="flex items-center rounded-full px-[1cqw] py-[0.5cqw] w-[18cqw] shadow-sm border transition-colors"
                            style={{
                                backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                borderColor: getLayoutColorAlpha('toolbar-bg', '92, 88, 152', 0.2)
                            }}
                        >
                            <Icon icon="lucide:search" className="w-[1.4cqw] h-[1.4cqw] shrink-0" style={{ color: getLayoutColor('toolbar-bg', '#8986B3') }} />
                            <input
                                type="text"
                                placeholder="Quick Search..."
                                value={searchQuery || ''}
                                onChange={(e) => setSearchQuery?.(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleQuickSearch?.(e.target.value)}
                                className="bg-transparent outline-none border-none text-[1.1cqw] ml-[0.5cqw] w-full placeholder:text-current placeholder:opacity-70"
                                style={{ color: getLayoutColor('toolbar-bg', '#2D2D2D') }}
                            />
                        </div>
                    )}

                    {/* Zoom Controls */}
                    {(settings?.viewing?.zoom ?? settings?.toolbar?.zoom ?? true) && (
                        <div
                            className="flex items-center rounded-full px-[1cqw] py-[0.4cqw] gap-[0.8cqw] backdrop-blur-md shadow-sm border transition-colors"
                            style={{
                                backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'),
                                borderColor: getLayoutColorAlpha('toolbar-bg', '92, 88, 152', 0.2)
                            }}
                        >
                            <button onClick={(e) => { e.stopPropagation(); handleZoomOut ? handleZoomOut() : setCurrentZoom?.(Math.max(0.5, (currentZoom || 1) - 0.25)); }} style={{ color: getLayoutColor('toolbar-bg', '#5C5898') }} className="hover:opacity-80 transition-opacity relative group">
                                <Icon icon="ph:magnifying-glass-minus" className="w-[1.2cqw] h-[1.2cqw]" />
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Zoom Out
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                            <span style={{ color: getLayoutColor('toolbar-bg', '#5C5898') }} className="font-bold text-[1cqw]">{Math.round((currentZoom || zoom || 1) * 100)}%</span>
                            <button onClick={(e) => { e.stopPropagation(); handleZoomIn ? handleZoomIn() : setCurrentZoom?.(Math.min(maxZoom, (currentZoom || 1) + 0.25)); }} style={{ color: getLayoutColor('toolbar-bg', '#5C5898') }} className="hover:opacity-80 transition-opacity relative group">
                                <Icon icon="ph:magnifying-glass-plus" className="w-[1.2cqw] h-[1.2cqw]" />
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Zoom In
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                            <button
                                onClick={(e) => { e.stopPropagation(); resetZoom ? resetZoom() : setCurrentZoom?.(1); }}
                                style={{
                                    backgroundColor: getLayoutColor('toolbar-bg', '#5C5898'),
                                    color: getLayoutColor('toolbar-text-main', '#FFFFFF')
                                }}
                                className="font-bold text-[0.9cqw] px-[1cqw] py-[0.3cqw] rounded-full ml-[0.2cqw] shadow-sm hover:opacity-90 transition-all relative group"
                            >
                                Reset
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Reset
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                        </div>
                    )}
                </div>

                {/* Title (Center Absolute) */}
                <div className="absolute left-1/2 -translate-x-1/2 font-bold text-[1.6cqw] tracking-wide filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.1)] pointer-events-auto" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                    {/* bookName hidden */}
                </div>

                {/* Right: Brand Logo */}
                <div className="pointer-events-auto flex items-center ml-auto">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isTablet={true}
                        theme="gray"
                    />
                </div>
            </div>

            {/* Middle Content Area */}
            <div className="flex-1 min-h-0 w-full relative flex items-center justify-center overflow-hidden pt-[3.5cqw]">
                {/* Left Chevron */}
                {(settings?.navigation?.nextPrevButtons ?? true) && (
                    <button
                        onClick={() => bookRef?.current?.pageFlip()?.flipPrev()}
                        className="absolute left-[3cqw] z-10 p-[1cqw] hover:opacity-80 transition-opacity"
                        style={{ color: getLayoutColor('search-text-v1', getLayoutColor('toolbar-bg', '#5C5898')) }}
                    >
                        <Icon icon="lucide:chevron-left" className="w-[3.5cqw] h-[4cqw]" />
                    </button>
                )}

                {/* Flipbook Container */}
                <div
                    className="relative flex items-center justify-center shrink-0 max-w-[calc(100%-14cqw)] z-20"
                    style={{
                        translate: `${offset}px 0`,
                        transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.5s ease-out',
                        transformOrigin: 'center center'
                    }}
                >
                    {children}
                </div>

                {/* Right Chevron */}
                {(settings?.navigation?.nextPrevButtons ?? true) && (
                    <button
                        onClick={() => bookRef?.current?.pageFlip()?.flipNext()}
                        className="absolute right-[3cqw] z-10 p-[1cqw] hover:opacity-80 transition-opacity"
                        style={{ color: getLayoutColor('search-text-v1', getLayoutColor('toolbar-bg', '#5C5898')) }}
                    >
                        <Icon icon="lucide:chevron-right" className="w-[3.5cqw] h-[4cqw]" />
                    </button>
                )}

                {/* Bottom Left Floating Badge */}
                {(settings?.navigation?.pageQuickAccess ?? true) && (
                    <div
                        className="absolute left-[3cqw] bottom-[2cqw] rounded-[0.4cqw] px-[1cqw] py-[0.4cqw] shadow-lg z-20 flex items-center"
                        style={{ backgroundColor: getLayoutColor('page-number-bg', getLayoutColor('toolbar-bg', '#5C5898')) }}
                    >
                        <span className="font-medium text-[1cqw]" style={{ color: getLayoutColor('page-number-text', getLayoutColor('toolbar-text-main', '#FFFFFF')) }}>Page </span>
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
                                    const pageNum = parseInt(pageInputValue, 10);
                                    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pagesCount) {
                                        onPageClick && onPageClick(pageNum - 1);
                                        if (bookRef?.current?.pageFlip) bookRef.current.pageFlip().turnToPage(pageNum - 1);
                                    } else {
                                        setPageInputValue(String(currentPage + 1));
                                    }
                                    e.target.blur();
                                }
                            }}
                            onBlur={() => {
                                const pageNum = parseInt(pageInputValue, 10);
                                if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pagesCount) {
                                    onPageClick && onPageClick(pageNum - 1);
                                    if (bookRef?.current?.pageFlip) bookRef.current.pageFlip().turnToPage(pageNum - 1);
                                } else {
                                    setPageInputValue(String(currentPage + 1));
                                }
                            }}
                            className="text-[1cqw] mx-[0.4cqw] px-[0.3cqw] py-[0.15cqw] font-medium rounded-[0.25cqw] outline-none text-center transition-colors shadow-inner box-border"
                            style={{
                                color: getLayoutColor('page-number-text', getLayoutColor('toolbar-text-main', '#FFFFFF')),
                                width: `${Math.max(String(pageInputValue || '').length, String(pagesCount || 0).length) + 1.6}ch`,
                                minWidth: '3.2ch',
                                backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.2),
                                border: `1px solid ${getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.35)}`
                            }}
                            onFocus={(e) => {
                                e.target.style.backgroundColor = getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.3);
                                e.target.style.borderColor = getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.6);
                            }}
                            onMouseOver={(e) => {
                                if (document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.25);
                                }
                            }}
                            onMouseOut={(e) => {
                                if (document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.2);
                                }
                            }}
                        />
                        <span className="font-medium text-[1cqw]" style={{ color: getLayoutColor('page-number-text', getLayoutColor('toolbar-text-main', '#FFFFFF')) }}> / {pagesCount}</span>
                    </div>
                )}
            </div>

            {/* Bottom Bar */}
            <div id="tablet-sound-portal" className="absolute inset-0 z-50 pointer-events-none"></div>
            <div className="w-full h-[8%] flex flex-col justify-center px-[4cqw] py-[0.5cqw] flex-shrink-0 z-[105] shadow-[0_-4px_15px_rgba(0,0,0,0.15)]" style={{ backgroundColor: getLayoutColor('bottom-toolbar-bg', getLayoutColor('toolbar-bg', '#5C5898')) }}>

                {/* Icons Row */}
                <div className="flex items-center justify-center gap-[3cqw] w-full mb-[0.8cqw]">
                    {(settings?.navigation?.tableOfContents ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} onClick={() => setShowTOC(!showTOC)}>
                            <Icon icon="fluent:text-bullet-list-24-filled" className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>TOC</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    TOC
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.navigation?.pageThumbnails ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} onClick={() => setShowThumbnails(!showThumbnails)}>
                            <Icon icon="ph:squares-four-fill" className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Thumbnails</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Thumbnails
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.toolbar?.gallery ?? settings?.interaction?.gallery ?? true) && (
                        <button
                            className={`hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center ${showGalleryPopup ? 'opacity-70' : ''}`}
                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                            onClick={() => {
                                setShowGalleryPopupMemo?.(!showGalleryPopup);
                                setShowTOC?.(false);
                                setShowThumbnails?.(false);
                            }}
                        >
                            <Icon icon="clarity:image-gallery-solid" className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Gallery</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Gallery
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}

                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick && onPageClick(0)} className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                            <Icon icon="ph:skip-back" className="w-[1.5cqw] h-[1.5cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>First</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    First
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.media?.autoFlip ?? true) && (
                        <button
                            onClick={() => {
                                if (setIsPlaying) {
                                    setIsPlaying(!isAutoFlipping);
                                } else {
                                    setIsAutoPlaying(!isAutoPlaying);
                                }
                            }}
                            className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                        >
                            <Icon icon={(isAutoFlipping || isAutoPlaying) ? "ph:pause-fill" : "ph:play-fill"} className="w-[1.8cqw] h-[1.8cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>{(isAutoFlipping || isAutoPlaying) ? 'Pause' : 'Play'}</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    {(isAutoFlipping || isAutoPlaying) ? 'Pause' : 'Play'}
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick && onPageClick(pagesCount - 1)} className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                            <Icon icon="ph:skip-forward" className="w-[1.5cqw] h-[1.5cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Last</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Last
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}

                    {(settings?.audio?.backgroundAudio ?? settings?.audio?.audio ?? settings?.media?.backgroundAudio ?? settings?.media?.audio ?? true) && (
                        <button
                            className={`hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center ${showSoundPopup ? 'opacity-70' : ''}`}
                            style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowSoundPopupMemo?.(!showSoundPopup);
                                setShowTOC?.(false);
                                setShowThumbnails?.(false);
                                setShowGalleryPopupMemo?.(false);
                            }}
                        >
                            <Icon icon="solar:music-notes-bold" className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Sound</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Sound
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}

                    {(settings?.interaction?.share ?? settings?.shareExport?.share ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} onClick={() => { if (handleShare) handleShare(() => setIsShareOpen(true)); else setIsShareOpen(true); }}>
                            <Icon icon="mage:share-fill" className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Share</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Share
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.interaction?.download ?? settings?.shareExport?.download ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} onClick={handleDownload}>
                            <Icon icon="meteor-icons:download" className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Download</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Download
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.interaction?.fullScreen ?? settings?.viewing?.fullScreen ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-opacity relative group flex flex-col items-center justify-center" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }} onClick={handleFullScreen}>
                            <Icon icon="lucide:fullscreen" className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Fullscreen</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Fullscreen
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                </div>

                {/* Progress Bar (Full Width Bottom) */}
                <div
                    className="w-full relative flex items-center cursor-pointer h-[1.5cqw] group"
                    ref={progressRef}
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
                >
                    <div className="w-full h-[0.25cqw] rounded-full overflow-hidden relative" style={{ backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.3) }}>
                        <div className="absolute left-0 top-0 h-full transition-all duration-300" style={{ width: `${progressPercentage}%`, backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF') }}></div>
                    </div>

                    {/* Hover Pagination Box */}
                    <AnimatePresence>
                        {!showThumbnails && progressHover.visible && progressHover.spread && (() => {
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
                            const containerW = progressHover.containerWidth || progressHover.rectWidth || 800;
                            const cqwToPx = containerW / 100;
                            const popupHalfPx = ((doubleWidthCqw + 1.6) * cqwToPx) / 2;
                            const barW = progressHover.rectWidth || (92 * cqwToPx);
                            const edgeSlackPx = 2.5 * cqwToPx;
                            const minCenterPx = Math.max(0, popupHalfPx - edgeSlackPx);
                            const maxCenterPx = Math.min(barW, barW - popupHalfPx + edgeSlackPx);
                            const clampedCenterPx = minCenterPx <= maxCenterPx
                                ? Math.max(minCenterPx, Math.min(progressHover.x, maxCenterPx))
                                : barW / 2;
                            const arrowOffsetPx = progressHover.x - clampedCenterPx;
                            const popupBg = getLayoutColorRgba('dropdown-bg', '85, 85, 85', 0.85, 1);

                            return (
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.9, y: 5 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.9, y: 5 }}
                                    transition={{ duration: 0.15, ease: "easeOut" }}
                                    className="absolute z-[120] bottom-[calc(100%+1cqw)] pointer-events-none"
                                    style={{ left: `${clampedCenterPx}px` }}
                                >
                                    <div
                                        className="absolute bottom-0 flex flex-col items-center p-[0.8cqw] rounded-[1cqw] shadow-2xl"
                                        style={{
                                            backgroundColor: popupBg,
                                            backdropFilter: 'blur(8px)',
                                            border: `1px solid ${getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 0.2)}`,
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
                                                    border: `1px solid ${getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 0.35)}`,
                                                    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.12)'
                                                }}
                                            >
                                                <div className="flex w-full h-full gap-0 bg-gray-200 justify-center">
                                                    {progressHover.spread.pages.map((page, pIdx) => (
                                                        <div
                                                            key={`${progressHover.spread.indices[0]}-${pIdx}`}
                                                            className={`flex-1 ${progressHover.spread.pages.length > 1 ? 'max-w-[50%]' : 'max-w-full'} bg-white overflow-hidden relative flex items-center justify-center`}
                                                            style={progressHover.spread.pages.length > 1 && pIdx === 0 ? { borderRight: `1px solid ${getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 0.25)}` } : undefined}
                                                        >
                                                            <PageThumbnail
                                                                html={page.html || page.content || ''}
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
                                                backgroundColor: getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 1)
                                            }}
                                        />

                                        <span
                                            className="font-semibold whitespace-nowrap text-[1.1cqw]"
                                            style={{ color: getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 1) }}
                                        >
                                            {progressHover.spread.label}
                                        </span>

                                        {/* Downward Arrow */}
                                        <div
                                            className="absolute top-full w-0 h-0 border-solid border-l-transparent border-r-transparent border-l-[0.7cqw] border-r-[0.7cqw] border-t-[1cqw]"
                                            style={{
                                                borderTopColor: popupBg,
                                                left: `calc(50% + ${arrowOffsetPx}px)`,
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

            <AnimatePresence>
                {showTOC && (
                    <TabletTableOfContentsPopup
                        settings={settings}
                        layoutColors={layoutColors}
                        onClose={() => setShowTOC(false)}
                        onNavigate={(idx) => {
                            if (onPageClick) onPageClick(idx);
                            if (bookRef?.current?.pageFlip) bookRef.current.pageFlip().turnToPage(idx);
                        }}
                        variant="layout7"
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {(settings?.navigation?.pageThumbnails ?? true) && showThumbnails && (
                    <React.Fragment key="thumb-panel-wrapper">
                        {/* Invisible backdrop to close thumbnails on click outside */}
                        <div
                            className="absolute inset-0 z-[100]"
                            onClick={(e) => { e.stopPropagation(); setShowThumbnails(false); }}
                        />
                        <motion.div
                            key="thumb-panel"
                            initial={{ y: '100%', x: '-50%' }}
                            animate={{ y: 0, x: '-50%' }}
                            exit={{ y: '100%', x: '-50%' }}
                            transition={{ duration: 0.3, ease: "easeInOut" }}
                            className="absolute z-[101] rounded-t-[1cqw] overflow-hidden pointer-events-auto"
                            onClick={(e) => e.stopPropagation()}
                            style={{
                                left: '50%',
                                bottom: '8%',
                                width: 'fit-content',
                                minWidth: '48cqw',
                                maxWidth: '82cqw',
                                backgroundColor: '#FFFFFF',
                                maxHeight: '45cqh',
                                boxShadow: '0 -1cqw 3cqw rgba(0,0,0,0.2)',
                                opacity: 1
                            }}
                        >
                            {/* Header */}
                            <div
                                className="flex items-center justify-between px-[2cqw] py-[1cqw] relative"
                                style={{ backgroundColor: getLayoutColorRgba('dropdown-bg', '85, 85, 85', 0.2, 1) }}
                            >
                                <span className="text-[1.3cqw] font-bold tracking-wide" style={{ color: getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 1) }}>Thumbnails</span>

                                {/* Drag handle */}
                                <div className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2">
                                    <div className="w-[4cqw] h-[0.3cqw] rounded-full" style={{ backgroundColor: getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 0.3) }} />
                                </div>

                                <button
                                    onClick={() => setShowThumbnails(false)}
                                    className="hover:scale-110 transition-all"
                                    style={{ color: getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 0.7) }}
                                >
                                    <Icon icon="lucide:x" className="w-[1.6cqw] h-[1.6cqw]" />
                                </button>
                            </div>

                            {/* Scrollable thumbnail row */}
                            {(() => {
                                const { singleWidthCqw: baseSingleWidthCqw } = getSpreadMetrics({
                                    baseHeightCqw: isLandscapeBook ? 5.6 : 6.8,
                                    maxSpreadWidthCqw: isLandscapeBook ? 20 : 12,
                                    pagesInSpread: 1
                                });
                                const totalItemsCqw = spreads.reduce((acc, s) => acc + (baseSingleWidthCqw * s.pages.length) + 0.4, 0) + Math.max(0, spreads.length - 1) * 1.5;
                                const fitsInOneRow = totalItemsCqw <= 79;

                                return (
                                    <div
                                        ref={thumbScrollRef}
                                        className={`flex flex-wrap gap-[1.5cqw] px-[1.5cqw] py-[2cqw] pb-[3cqw] overflow-y-auto max-h-[35cqh] ${fitsInOneRow ? 'justify-center' : 'justify-start'}`}
                                        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', backgroundColor: getLayoutColorRgba('dropdown-text', '255, 255, 255', 0, 1) }}
                                    >
                                {spreads.map((spread, idx) => {
                                    const isSelected = spread.indices.includes(currentPage);
                                    const isProgressHovered = Boolean(
                                        progressHover.visible &&
                                        progressHover.spread &&
                                        progressHover.spread.indices[0] === spread.indices[0]
                                    );
                                    const isHighlighted = isSelected || isProgressHovered;
                                    const { heightCqw, singleWidthCqw, totalWidthCqw, scale } = getSpreadMetrics({
                                        baseHeightCqw: isLandscapeBook ? 5.6 : 6.8,
                                        maxSpreadWidthCqw: isLandscapeBook ? 20 : 12,
                                        pagesInSpread: spread.pages.length
                                    });
                                    return (
                                        <div
                                            key={idx}
                                            data-thumb-index={idx}
                                            onClick={() => { if (onPageClick) onPageClick(spread.indices[0]); if (bookRef?.current?.pageFlip) bookRef.current.pageFlip().turnToPage(spread.indices[0]); setShowThumbnails(false); }}
                                            className={`flex-shrink-0 flex flex-col items-center gap-[0.5cqw] cursor-pointer group transition-transform duration-200 ${isProgressHovered ? 'scale-[1.06] relative z-10' : ''}`}
                                        >
                                            <div
                                                className="rounded-[0.5cqw] overflow-hidden transition-all duration-200 group-hover:scale-[1.03]"
                                                style={{
                                                    width: `${totalWidthCqw + 0.4}cqw`,
                                                    height: `${heightCqw + 0.4}cqw`,
                                                    border: isProgressHovered
                                                        ? `0.25cqw solid ${getLayoutColorRgba('dropdown-bg', '85, 85, 85', 0.2, 1)}`
                                                        : isSelected
                                                            ? `0.2cqw solid ${getLayoutColorRgba('dropdown-bg', '85, 85, 85', 0.2, 1)}`
                                                            : '0.15cqw solid rgba(0,0,0,0.08)',
                                                    boxShadow: isProgressHovered
                                                        ? '0 8px 20px rgba(0, 0, 0, 0.22)'
                                                        : isSelected
                                                            ? `0 0 0 0.15cqw ${getLayoutColorRgba('dropdown-bg', '85, 85, 85', 0.2, 1)}`
                                                            : '0 0.2cqw 0.5cqw rgba(0,0,0,0.1)',
                                                    padding: '0.2cqw',
                                                    backgroundColor: 'white'
                                                }}
                                            >
                                                <div className="w-full h-full overflow-hidden bg-white rounded-[0.2cqw] relative flex items-center justify-center gap-0">
                                                    {spread.pages.map((page, pIdx) => {
                                                        const isLeftOfSpread = pIdx === 0 && spread.pages.length > 1;
                                                        return (
                                                            <div
                                                                key={`${idx}-${pIdx}`}
                                                                className={`bg-white overflow-hidden relative flex items-center justify-center h-full ${spread.pages.length > 1 ? 'border-r border-gray-200/80 last:border-r-0' : ''}`}
                                                                style={{ width: `${singleWidthCqw}cqw` }}
                                                            >
                                                                <PageThumbnail
                                                                    html={page.html || page.content || ''}
                                                                    index={spread.indices[pIdx]}
                                                                    scale={scale}
                                                                    baseWidth={pageWidth}
                                                                    baseHeight={pageHeight}
                                                                />
                                                                {isLeftOfSpread && (
                                                                    <div className="pointer-events-none absolute inset-y-0 right-0 w-[0.6cqw] bg-gradient-to-l from-black/[0.06] to-transparent" />
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                            <span className={`text-[1cqw] transition-colors ${isHighlighted ? 'font-bold' : 'font-medium'}`} style={{ color: getLayoutColorRgba('dropdown-bg', '85, 85, 85', 0.2, isHighlighted ? 1 : 0.6) }}>
                                                {spread.label}
                                            </span>
                                        </div>
                                    );
                                })}
                                    </div>
                                );
                            })()}
                        </motion.div>
                    </React.Fragment>
                )}
            </AnimatePresence>

            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                isTabletLayout={true}
                currentBook={currentBook || settings}
                activeLayout={activeLayout || '8'}
            />

            <AnimatePresence>
                {showGallery && (
                    <TabletGalleryPopup
                        onClose={() => setShowGallery(false)}
                        settings={settings}
                    />
                )}
            </AnimatePresence>
        </div>
    );
};

export default TabletLayout7;
