import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
import TabletTableOfContentsPopup from './TabletTableOfContentsPopup';
import ShareModal from '../../../ShareModal';
import BrandLogo from '../../common/BrandLogo';
import PageThumbnail from '../../common/PageThumbnail';
import useTabletThumbnailSize, { isPdfBook } from './useTabletThumbnailSize';

const getLayoutColor = (id, defaultColor) => `var(--${id}, ${defaultColor})`;
const getLayoutColorRgba = (id, defaultRgb, defaultOpacity) =>
    `rgba(var(--${id}-rgb, ${defaultRgb}), var(--${id}-opacity, ${defaultOpacity}))`;

const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
};

const TabletLayout3 = ({ children, bookRef, currentPage, pages, offset = 0, onPageClick, settings, logoSettings, bookName = "Name of the Book", showTOC, setShowTOCMemo, showThumbnailBar, setShowThumbnailBarMemo, showGalleryPopup, setShowGalleryPopupMemo, showSoundPopup, setShowSoundPopupMemo, showProfilePopup, setShowProfilePopupMemo, showExportPopup, setShowExportPopupMemo, handleShare, handleDownload, currentBook, activeLayout, handleFullScreen }) => {
    const { containerRef: tabletContainerRef, pageWidth, pageHeight, getSpreadMetrics } = useTabletThumbnailSize(children);
    const isPdfProject = isPdfBook({ currentBook, settings, pages });
    const textFont = settings?.navigation?.addTextToIconsSettings?.font || settings?.addTextToIconsSettings?.font || settings?.toolbar?.textProperties?.font || 'Arial';
    const totalPages = Array.isArray(pages) ? pages.length : pages || 12;
    const displayPage = (currentPage || 0) + 1;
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
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);
    const [visibleIndices, setVisibleIndices] = useState([]);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isShareOpen, setIsShareOpen] = useState(false);

    useEffect(() => {
        if (isPlaying && currentPage >= totalPages - 1 && totalPages > 1) {
            setIsPlaying(false);
        }
    }, [currentPage, isPlaying, totalPages]);

    useEffect(() => {
        let interval;
        if (isPlaying) {
            interval = setInterval(() => {
                if (bookRef?.current?.pageFlip) {
                    if (currentPage >= totalPages - 1) {
                        setIsPlaying(false);
                    } else {
                        bookRef.current.pageFlip().flipNext();
                    }
                }
            }, 2500);
        }
        return () => clearInterval(interval);
    }, [isPlaying, bookRef, currentPage, totalPages]);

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

        setShowTOCMemo?.(false);
        setShowThumbnailBarMemo?.(false);
        if (onPageClick) onPageClick(info.targetIdx);
        else bookRef?.current?.pageFlip()?.turnToPage(info.targetIdx);
    };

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
    }, []);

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

    useEffect(() => {
        if (!showThumbnailBar || !progressHover.visible || !progressHover.spread || !scrollRef.current) return;
        const hoveredSpreadIdx = spreads.findIndex(s => s.indices[0] === progressHover.spread.indices[0]);
        if (hoveredSpreadIdx < 0) return;
        const hoveredElem = scrollRef.current.querySelector(`[data-index="${hoveredSpreadIdx}"]`);
        if (hoveredElem) {
            hoveredElem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [showThumbnailBar, progressHover.visible, progressHover.spread, spreads]);

    return (
        <div
            ref={tabletContainerRef}
            className="relative w-full h-full flex flex-col font-sans overflow-hidden "
            style={{ containerType: 'inline-size' }}
        >
            {/* Top Bar */}
            <div className="w-full h-[7.5%] flex items-center px-[2cqw] flex-shrink-0 z-20 shadow-sm relative justify-between" style={{ backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', '1') }}>

                {/* Left: Search Bar */}
                {(settings?.interaction?.search ?? true) && !isPdfProject ? (
                    <div className="flex-none flex items-center h-full py-[1.2cqw]">
                        <div className="relative w-[18cqw] h-[70%] rounded-full flex items-center px-[1cqw]" style={{ backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                            <Icon icon="lucide:search" className="w-[1.2cqw] h-[1.2cqw]" style={{ color: getLayoutColor('toolbar-bg', '#555555'), opacity: 'var(--toolbar-bg-opacity, 1)' }} />
                            <style>{`
                                .tablet-layout3-search::placeholder {
                                    color: ${getLayoutColor('toolbar-bg', '#555555')} !important;
                                    opacity: 0.75;
                                }
                            `}</style>
                            <input
                                type="text"
                                placeholder="Quick Search..."
                                className="tablet-layout3-search bg-transparent border-none outline-none w-full h-full text-[1cqw] ml-[0.6cqw] font-medium"
                                style={{ color: getLayoutColor('toolbar-bg', '#555555'), opacity: 'var(--toolbar-bg-opacity, 1)' }}
                            />
                        </div>
                    </div>
                ) : (
                    <div className="w-[18cqw]" />
                )}

                {/* Center: Icons */}
                <div className="flex-none flex items-center gap-[1.5cqw] absolute left-1/2 -translate-x-1/2">
                    {(settings?.navigation?.tableOfContents ?? true) && (
                        <button
                            className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            onClick={() => {
                                if (setShowTOCMemo) {
                                    setShowTOCMemo(!showTOC);
                                }
                            }}
                        >
                            <Icon icon="fluent:text-bullet-list-24-filled" className="w-[1.9cqw] h-[1.9cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>TOC</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    TOC
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.navigation?.pageThumbnails ?? true) && (
                        <button
                            className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            onClick={() => {
                                if (showThumbnailBar) {
                                    setShowThumbnailBarMemo?.(false);
                                } else {
                                    if (progressHoverRef.current) cancelAnimationFrame(progressHoverRef.current);
                                    setProgressHover(prev => (prev.visible ? { ...prev, visible: false } : prev));
                                    setShowTOCMemo?.(false);
                                    setShowThumbnailBarMemo?.(true);
                                }
                            }}
                        >
                            <Icon icon="ph:squares-four-fill" className="w-[1.9cqw] h-[1.9cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Thumbnails</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Thumbnails
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.toolbar?.gallery ?? settings?.interaction?.gallery ?? true) && (
                        <button
                            className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            onClick={() => {
                                if (setShowGalleryPopupMemo) {
                                    setShowGalleryPopupMemo(!showGalleryPopup);
                                }
                            }}
                        >
                            <Icon icon="clarity:image-gallery-solid" className="w-[1.9cqw] h-[1.9cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Gallery</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Gallery
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.audio?.backgroundAudio ?? settings?.audio?.audio ?? settings?.media?.backgroundAudio ?? settings?.media?.audio ?? true) && (
                        <button
                            className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            onClick={() => {
                                if (setShowSoundPopupMemo) {
                                    setShowSoundPopupMemo(!showSoundPopup);
                                }
                            }}
                        >
                            <Icon icon="solar:music-notes-bold" className="w-[1.9cqw] h-[1.9cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Sound</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Sound
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}

                    {(settings?.interaction?.share ?? settings?.shareExport?.share ?? true) && (
                        <button 
                            className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            onClick={() => {
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                setShowGalleryPopupMemo?.(false);
                                setShowSoundPopupMemo?.(false);
                                setShowProfilePopupMemo?.(false);
                                setShowExportPopupMemo?.(false);
                                if (handleShare) handleShare(() => setIsShareOpen(true));
                                else setIsShareOpen(true);
                            }}
                        >
                            <Icon icon="mage:share-fill" className="w-[1.9cqw] h-[1.9cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Share</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Share
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.interaction?.download ?? settings?.shareExport?.download ?? true) && (
                        <button
                            className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowTOCMemo?.(false);
                                setShowThumbnailBarMemo?.(false);
                                setShowGalleryPopupMemo?.(false);
                                setShowSoundPopupMemo?.(false);
                                setShowProfilePopupMemo?.(false);
                                setShowExportPopupMemo?.(false);
                                handleDownload?.();
                            }}
                        >
                            <Icon icon="meteor-icons:download" className="w-[1.9cqw] h-[1.9cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Download</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Download
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.interaction?.fullScreen ?? settings?.viewing?.fullScreen ?? true) && (
                        <button 
                            className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                            style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                            onClick={() => handleFullScreen?.()}
                        >
                            <Icon icon="lucide:fullscreen" className="w-[1.9cqw] h-[1.9cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Fullscreen</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Fullscreen
                                    <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                </div>

                {/* Right: Brand Logo */}
                <div className="flex-none flex items-center ml-[1cqw]">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isTablet={true}
                    />
                </div>
            </div>

            {/* Thumbnail Bar */}
            {showThumbnailBar && (
                <div className="absolute top-[10%] left-1/2 -translate-x-1/2 z-[150] pointer-events-auto">
                    <div
                        className="relative flex items-center shadow-[0_0.5cqw_2cqw_rgba(0,0,0,0.25)] rounded-[1.5cqw] px-[1cqw] py-[1cqw]"
                        style={{
                            width: 'fit-content',
                            maxWidth: '85cqw',
                            backgroundColor: getLayoutColor('dropdown-bg', '#FFFFFF')
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {spreads.length > 6 && (
                            <button
                                className={`flex items-center justify-center shrink-0 transition-opacity z-20 px-[0.5cqw] ${canScrollLeft ? 'opacity-100 cursor-pointer' : 'opacity-30 cursor-default'}`}
                                style={{ color: getLayoutColor('dropdown-text', '#555555') }}
                                onClick={(e) => { e.stopPropagation(); if (canScrollLeft) scroll('left'); }}
                            >
                                <Icon icon="lucide:chevron-left" className="w-[2cqw] h-[2cqw]" />
                            </button>
                        )}

                        <div
                            ref={scrollRef}
                            className="flex items-center flex-1 min-w-0 overflow-x-auto no-scrollbar scroll-smooth relative scroll-px-[1cqw]"
                            style={{
                                paddingLeft: '1cqw',
                                paddingRight: '1cqw',
                                paddingTop: '0.4cqw',
                                paddingBottom: '0.4cqw',
                                gap: '1.5cqw'
                            }}
                            onScroll={checkScroll}
                        >
                            {spreads.map((spread, idx) => {
                                const isActive = spread.indices.includes(currentPage);
                                const isProgressHovered = Boolean(
                                    progressHover.visible &&
                                    progressHover.spread &&
                                    progressHover.spread.indices[0] === spread.indices[0]
                                );
                                const isHighlighted = isActive || isProgressHovered;
                                const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                                    baseHeightCqw: 6.5,
                                    maxSpreadWidthCqw: 19,
                                    pagesInSpread: spread.pages.length
                                });
                                const hasDoubleSpread = spreads.some(s => s.pages.length > 1);
                                const { totalWidthCqw: outerWidthCqw } = getSpreadMetrics({
                                    baseHeightCqw: 6.5,
                                    maxSpreadWidthCqw: 19,
                                    pagesInSpread: hasDoubleSpread ? 2 : 1
                                });
                                return (
                                    <div
                                        key={idx}
                                        data-index={idx}
                                        className={`thumbnail-item flex flex-col items-center shrink-0 cursor-pointer rounded-[0.8cqw] p-[0.4cqw] border-[0.3cqw] transition-all duration-200 gap-[0.3cqw] ${isActive ? 'active-thumbnail' : ''}`}
                                        style={{
                                            width: 'fit-content',
                                            borderColor: isHighlighted ? getLayoutColor('dropdown-text', '#555555') : 'transparent',
                                            backgroundColor: isHighlighted ? getLayoutColor('dropdown-text', '#555555') : 'transparent',
                                            boxShadow: isProgressHovered ? `0 0 0 1.5px ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.85)}` : 'none',
                                            transform: isProgressHovered ? 'scale(1.03)' : 'scale(1)'
                                        }}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (onPageClick) onPageClick(spread.indices[0]);
                                            else if (bookRef?.current?.pageFlip) {
                                                bookRef.current.pageFlip().turnToPage(spread.indices[0]);
                                            }
                                        }}
                                    >
                                        <div
                                            className="flex items-center justify-center"
                                            style={{ width: `${outerWidthCqw}cqw`, height: `${heightCqw}cqw` }}
                                        >
                                            <div
                                                className="relative overflow-hidden bg-white rounded-[0.4cqw]"
                                                style={{
                                                    width: `${totalWidthCqw}cqw`,
                                                    height: `${heightCqw}cqw`,
                                                    border: `1px solid ${getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.25)}`
                                                }}
                                            >
                                                {/* Inner Flex Container for Spread */}
                                                <div className="flex w-full h-full gap-0 justify-center bg-white">
                                                    {spread.pages.map((page, pIdx) => (
                                                        <div key={pIdx} className={`flex-1 ${spread.pages.length > 1 ? 'max-w-[50%] border-r border-gray-200/80 last:border-r-0' : 'max-w-full'} h-full relative bg-white overflow-hidden flex items-center justify-center`}>
                                                            {(isActive || isProgressHovered || visibleIndices.includes(idx) ||
                                                                (visibleIndices.length > 0 && Math.abs(idx - visibleIndices[0]) <= 5) ||
                                                                (visibleIndices.length > 0 && Math.abs(idx - visibleIndices[visibleIndices.length - 1]) <= 5)
                                                            ) ? (
                                                                <PageThumbnail html={page.html || page.content} index={spread.indices[pIdx]} scale={scale} baseWidth={pageWidth} baseHeight={pageHeight} />
                                                            ) : (
                                                                <div className="w-full h-full bg-white flex items-center justify-center">
                                                                    <div className="w-4 h-4 border-2 border-gray-200 border-t-gray-400 rounded-full animate-spin"></div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="w-full flex-1 flex items-center justify-center">
                                            <span
                                                className={`text-[0.95cqw] font-bold tracking-tight pb-[0.2cqw]`}
                                                style={{ color: isHighlighted ? getLayoutColor('dropdown-bg', '#FFFFFF') : getLayoutColor('dropdown-text', '#555555') }}
                                            >
                                                {spread.label}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {spreads.length > 6 && (
                            <button
                                className={`flex items-center justify-center shrink-0 transition-opacity z-20 px-[0.5cqw] ${canScrollRight ? 'opacity-100 cursor-pointer' : 'opacity-30 cursor-default'}`}
                                style={{ color: getLayoutColor('dropdown-text', '#555555') }}
                                onClick={(e) => { e.stopPropagation(); if (canScrollRight) scroll('right'); }}
                            >
                                <Icon icon="lucide:chevron-right" className="w-[2cqw] h-[2cqw]" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Middle Content Area */}
            <div className="flex-1 min-h-0 w-full relative flex items-center justify-center overflow-hidden">
                {/* Navigation Arrows */}
                <style>{`
                    .tablet-layout3-arrow {
                        background-color: ${getLayoutColorRgba('toolbar-bg', '87, 92, 156', '1')};
                    }
                    .tablet-layout3-arrow:hover {
                        filter: brightness(115%);
                    }
                `}</style>
                {/* Left Arrow */}
                {(settings?.navigation?.nextPrevButtons ?? true) && (
                    <button
                        className="tablet-layout3-arrow absolute left-[3cqw] z-10 w-[3cqw] h-[3cqw] rounded-full flex items-center justify-center transition-colors shadow-md"
                        style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                        onClick={() => {
                            if (bookRef?.current?.pageFlip) {
                                bookRef.current.pageFlip().flipPrev();
                            }
                        }}
                    >
                        <Icon icon="ph:caret-left-bold" className="w-[1.5cqw] h-[1.5cqw]" />
                    </button>
                )}

                {/* Right Arrow */}
                {(settings?.navigation?.nextPrevButtons ?? true) && (
                    <button
                        className="tablet-layout3-arrow absolute right-[3cqw] z-10 w-[3cqw] h-[3cqw] rounded-full flex items-center justify-center transition-colors shadow-md"
                        style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                        onClick={() => {
                            if (bookRef?.current?.pageFlip) {
                                bookRef.current.pageFlip().flipNext();
                            }
                        }}
                    >
                        <Icon icon="ph:caret-right-bold" className="w-[1.5cqw] h-[1.5cqw]" />
                    </button>
                )}

                <div
                    className="relative z-20 flex items-center justify-center shrink-0 max-w-[calc(100%-14cqw)]"
                    style={{
                        translate: `${offset}px 0`,
                        transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.5s ease-out',
                        transformOrigin: 'center center'
                    }}
                >
                    {children}
                </div>
            </div>

            {/* Bottom Bar */}
            <div className="w-full h-[6.5%] flex flex-col justify-center px-[2cqw] relative flex-shrink-0 z-20 shadow-[0_-2px_10px_rgba(0,0,0,0.1)]" style={{ backgroundColor: getLayoutColorRgba('bottom-toolbar-bg', '62, 68, 145', '1') }}>

                <div className="flex items-center justify-between w-full -mt-[1.1cqw] relative z-20">
                    {/* Left: Page Info */}
                    {(settings?.navigation?.pageQuickAccess ?? true) && (
                        <div className="px-[1.2cqw] pb-[0.5cqw] pt-[0.3cqw] rounded-[0.4cqw] text-[1cqw] font-semibold shadow-sm translate-y-[0.2cqw]" style={{ backgroundColor: getLayoutColorRgba('search-bg-v2', '255, 255, 255', '1'), color: getLayoutColor('search-text-v1', '#555555') }}>
                            Page {displayPage} / {totalPages}
                        </div>
                    )}

                    {/* Center: Playback Controls */}
                    <div className="flex items-center gap-[1.5cqw] absolute left-1/2 -translate-x-1/2">
                        {(settings?.navigation?.startEndNav ?? true) && (
                            <button
                                className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                                style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                                onClick={() => {
                                    if (bookRef?.current?.pageFlip) {
                                        bookRef.current.pageFlip().turnToPage(0);
                                    }
                                }}
                            >
                                <Icon icon="ph:skip-back" className="w-[1.4cqw] h-[1.4cqw]" />
                                {settings?.toolbar?.addTextBelowIcons && (
                                    <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>First</span>
                                )}
                                {!settings?.toolbar?.addTextBelowIcons && (
                                    <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                        First
                                        <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                    </div>
                                )}
                            </button>
                        )}
                        {(settings?.media?.autoFlip ?? true) && (
                            <button
                                className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                                style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                                onClick={() => {
                                    if (!isPlaying && currentPage >= totalPages - 1 && bookRef?.current?.pageFlip) {
                                        bookRef.current.pageFlip().turnToPage(0);
                                    }
                                    setIsPlaying(!isPlaying);
                                }}
                            >
                                <Icon icon={isPlaying ? "ph:pause-fill" : "ph:play-fill"} className="w-[1.6cqw] h-[1.6cqw]" />
                                {settings?.toolbar?.addTextBelowIcons && (
                                    <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>{isPlaying ? 'Pause' : 'Play'}</span>
                                )}
                                {!settings?.toolbar?.addTextBelowIcons && (
                                    <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                        {isPlaying ? 'Pause' : 'Play'}
                                        <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                    </div>
                                )}
                            </button>
                        )}
                        {(settings?.navigation?.startEndNav ?? true) && (
                            <button
                                className="transition-colors hover:opacity-80 relative group flex flex-col items-center justify-center"
                                style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
                                onClick={() => {
                                    if (bookRef?.current?.pageFlip) {
                                        const lastIndex = Array.isArray(pages) ? pages.length - 1 : (pages || 12) - 1;
                                        bookRef.current.pageFlip().turnToPage(lastIndex);
                                    }
                                }}
                            >
                                <Icon icon="ph:skip-forward" className="w-[1.4cqw] h-[1.4cqw]" />
                                {settings?.toolbar?.addTextBelowIcons && (
                                    <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Last</span>
                                )}
                                {!settings?.toolbar?.addTextBelowIcons && (
                                    <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                        Last
                                        <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                    </div>
                                )}
                            </button>
                        )}
                    </div>

                    {/* Right: Zoom Controls */}
                    {(settings?.viewing?.zoom ?? settings?.toolbar?.zoom ?? true) && (
                        <div
                            className="rounded-[0.5cqw] flex items-center px-[0.8cqw] py-[0.3cqw] gap-[0.8cqw] border shadow-sm translate-y-[0.2cqw]"
                            style={{
                                backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.14),
                                borderColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.25)
                            }}
                        >
                            <button className="hover:opacity-80 transition-opacity relative group" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}>
                                <Icon icon="fluent:zoom-out-24-regular" className="w-[1.4cqw] h-[1.4cqw]" />
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Zoom Out
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                            <span className="text-[1cqw] font-semibold min-w-[3cqw] text-center" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}>100%</span>
                            <button className="hover:opacity-80 transition-opacity relative group" style={{ color: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}>
                                <Icon icon="fluent:zoom-in-24-regular" className="w-[1.4cqw] h-[1.4cqw]" />
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Zoom In
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                            <button className="px-[1cqw] py-[0.3cqw] rounded-[0.4cqw] text-[0.9cqw] font-semibold hover:opacity-90 transition-colors ml-[0.2cqw] relative group"
                                style={{
                                    backgroundColor: getLayoutColorRgba('toolbar-bg', '87, 92, 156', '1'),
                                    color: getLayoutColor('toolbar-icon', '#FFFFFF'),
                                    opacity: 'var(--toolbar-icon-opacity, 1)'
                                }}
                            >
                                Reset
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    Reset
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            </button>
                        </div>
                    )}
                </div>

                {/* Progress Line */}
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
                        if (e.pointerType === 'mouse' || isScrubbingRef.current) {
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
                            setShowTOCMemo?.(false);
                            setShowThumbnailBarMemo?.(false);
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
                    className="absolute bottom-[0.15cqw] left-[20cqw] right-[20cqw] py-[0.45cqw] cursor-pointer group"
                >
                    <div
                        className="w-full h-[0.25cqw] min-h-[2px] rounded-full relative overflow-hidden"
                        style={{ backgroundColor: getLayoutColorAlpha('toolbar-icon', '255, 255, 255', 0.3) }}
                    >
                        <div
                            className="absolute left-0 top-0 h-full rounded-full transition-all duration-300"
                            style={{ width: `${progressPercentage}%`, backgroundColor: getLayoutColor('toolbar-icon', '#FFFFFF'), opacity: 'var(--toolbar-icon-opacity, 1)' }}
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
                                    className="absolute z-[100] bottom-[calc(100%+3.8cqw)] pointer-events-none"
                                    style={{ left: `${progressHover.percentage * 100}%` }}
                                >
                                    <div
                                        className="absolute bottom-0 flex flex-col items-center p-[0.8cqw] rounded-[1cqw] shadow-2xl"
                                        style={{
                                            backgroundColor: getLayoutColorRgba('dropdown-bg', '255, 255, 255', '1'),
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
                                                    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.1)'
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
                                                backgroundColor: getLayoutColorAlpha('dropdown-text', '85, 85, 85', 0.35)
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
                                                borderTopColor: getLayoutColorRgba('dropdown-bg', '255, 255, 255', '1'),
                                                left: '50%',
                                                transform: 'translateX(-50%)',
                                                filter: 'drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.14))'
                                            }}
                                        />
                                    </div>
                                </motion.div>
                            );
                        })()}
                    </AnimatePresence>
                </div>
            </div>

            {showTOC && (
                <TabletTableOfContentsPopup
                    onClose={() => setShowTOCMemo?.(false)}
                    onNavigate={(idx) => {
                        if (onPageClick) {
                            onPageClick(idx);
                        } else if (bookRef?.current?.pageFlip) {
                            bookRef.current.pageFlip().turnToPage(idx + 1);
                        }
                    }}
                    settings={settings}
                    variant="layout3"
                />
            )}

            <div id="tablet-sound-portal" className="absolute inset-0 z-50 pointer-events-none"></div>
            <div id="tablet-profile-portal" className="absolute inset-0 z-[55] pointer-events-none"></div>
            <div id="tablet-download-portal" className="absolute inset-0 z-[60] pointer-events-none"></div>

            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                isTabletLayout={true}
                currentBook={currentBook || settings}
                activeLayout={activeLayout || '3'}
            />
        </div>
    );
};

export default TabletLayout3;
