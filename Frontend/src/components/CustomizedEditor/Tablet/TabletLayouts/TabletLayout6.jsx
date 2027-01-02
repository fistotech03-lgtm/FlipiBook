import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
import ShareModal from '../../../ShareModal';
import TabletTableOfContentsPopup from './TabletTableOfContentsPopup';
import BrandLogo from '../../common/BrandLogo';
import PageThumbnail from '../../common/PageThumbnail';
import useTabletThumbnailSize, { isPdfBook } from './useTabletThumbnailSize';

const TabletLayout6 = ({ 
    children, 
    bookRef, 
    currentPage = 0, 
    pages, 
    offset = 0, 
    bookName,
    onPageClick,
    currentZoom,
    zoom = 1,
    currentBook,
    activeLayout,
    settings,
    logoSettings,
    showTOC,
    setShowTOCMemo,
    showThumbnailBar,
    setShowThumbnailBarMemo,
    showSoundPopup,
    setShowSoundPopupMemo,
    showProfilePopup,
    setShowProfilePopupMemo,
    showGalleryPopup,
    setShowGalleryPopupMemo,
    isAutoFlipping = false,
    setIsPlaying,
    handleShare,
    handleDownload,
    handleFullScreen,
    layoutColors: propLayoutColors,
    searchQuery = '',
    setSearchQuery,
    handleQuickSearch
}) => {
    const { containerRef: tabletContainerRef, pageWidth, pageHeight, pageRatio, isLandscapeBook, getSpreadMetrics } = useTabletThumbnailSize(children);
    const isPdfProject = isPdfBook({ currentBook, settings, pages });
    const layoutColors = propLayoutColors || settings?.Layouts?.layoutColors || settings?.layoutColors;
    const layoutColorsArray = Array.isArray(layoutColors) ? layoutColors : (layoutColors?.[activeLayout || 6] || []);

    const getLayoutColor = (id, defaultColor) => {
        if (layoutColorsArray && layoutColorsArray.length > 0) {
            const colorObj = layoutColorsArray.find(c => c && c.id === id);
            if (colorObj && colorObj.hex) {
                return colorObj.hex;
            }
        }
        return `var(--${id}, ${defaultColor})`;
    };

    const getLayoutColorAlpha = (id, defaultRgb, alpha) => {
        if (layoutColorsArray && layoutColorsArray.length > 0) {
            const colorObj = layoutColorsArray.find(c => c && c.id === id);
            if (colorObj) {
                const op = colorObj.opacity !== undefined ? colorObj.opacity / 100 : 1;
                if (colorObj.hex) {
                    const hex = colorObj.hex.replace('#', '');
                    const r = parseInt(hex.length === 3 ? hex.charAt(0) + hex.charAt(0) : hex.substring(0, 2), 16);
                    const g = parseInt(hex.length === 3 ? hex.charAt(1) + hex.charAt(1) : hex.substring(2, 4), 16);
                    const b = parseInt(hex.length === 3 ? hex.charAt(2) + hex.charAt(2) : hex.substring(4, 6), 16);
                    if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
                        const finalAlpha = alpha !== undefined ? (op * alpha) : op;
                        return `rgba(${r}, ${g}, ${b}, ${finalAlpha})`;
                    }
                }
                const finalAlpha = alpha !== undefined ? (op * alpha) : op;
                return `rgba(var(--${id}-rgb, ${defaultRgb}), ${finalAlpha})`;
            }
        }
        const cssOpacity = alpha !== undefined ? `calc(var(--${id}-opacity, 1) * ${alpha})` : `var(--${id}-opacity, 1)`;
        return `rgba(var(--${id}-rgb, ${defaultRgb}), ${cssOpacity})`;
    };

    const getLayoutColorRgba = (id, defaultRgb) => getLayoutColorAlpha(id, defaultRgb, 1);

    const [isShareOpen, setIsShareOpen] = useState(false);
    const [tocSearchQuery, setTocSearchQuery] = useState('');

    const closeAllPopups = () => {
        setShowTOCMemo?.(false);
        setShowThumbnailBarMemo?.(false);
        setShowSoundPopupMemo?.(false);
        setShowGalleryPopupMemo?.(false);
        setIsShareOpen(false);
    };
    const progressRef = useRef(null);
    const progressHoverRef = useRef(null);
    const thumbScrollRef = useRef(null);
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
    const [pageInputValue, setPageInputValue] = useState(String(currentPage + 1));
    const textFont = settings?.navigation?.addTextToIconsSettings?.font || settings?.addTextToIconsSettings?.font || settings?.toolbar?.textProperties?.font || 'Arial';

    useEffect(() => {
        setPageInputValue(String(currentPage + 1));
    }, [currentPage]);

    const spreads = useMemo(() => {
        if (!pages || !pages.length) return [];
        const result = [];
        result.push({ 
            pages: [pages[0]], 
            indices: [0],
            label: 'Page 1'
        });
        for (let i = 1; i < pages.length; i += 2) {
            const spreadPages = [pages[i]];
            const indices = [i];
            let label = `Page ${i + 1}`;
            if (i + 1 < pages.length) {
                spreadPages.push(pages[i + 1]);
                indices.push(i + 1);
                label = `Page ${i + 1}-${i + 2}`;
            }
            result.push({ pages: spreadPages, indices, label });
        }
        return result;
    }, [pages]);
    
    const pagesCount = pages ? (Array.isArray(pages) ? pages.length : pages) : 12;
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
        return { boundedX, percentage, targetIdx, activeSpread, rectWidth: rect.width };
    }, [pagesCount, spreads]);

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
        if (!showThumbnailBar || !progressHover.visible || !progressHover.spread || !thumbScrollRef.current) return;
        const hoveredSpreadIdx = spreads.findIndex(s => s.indices[0] === progressHover.spread.indices[0]);
        if (hoveredSpreadIdx < 0) return;
        const hoveredElem = thumbScrollRef.current.querySelector(`[data-index="${hoveredSpreadIdx}"]`);
        if (hoveredElem) {
            hoveredElem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [showThumbnailBar, progressHover.visible, progressHover.spread, spreads]);

    return (
        <div ref={tabletContainerRef} className="relative w-full h-full flex flex-col font-sans overflow-hidden" style={{ containerType: 'inline-size' }}>
      <div id="tablet-download-portal" className="absolute inset-0 z-[60] pointer-events-none"></div>
      <div id="tablet-sound-portal" className="absolute inset-0 z-[60] pointer-events-none"></div>
            
            {/* Thumbnails Popup */}
            {showThumbnailBar && !showTOC && !showSoundPopup && !showGalleryPopup && !isShareOpen && (
                <div 
                    className="absolute left-[7cqw] bottom-[7.5%] top-[14cqw] w-[26cqw] rounded-t-[1.5cqw] z-[100] flex flex-col shadow-[-10px_0px_40px_rgba(0,0,0,0.15)] overflow-hidden border-t-[0.1cqw] border-l-[0.1cqw] border-r-[0.1cqw] backdrop-blur-md pointer-events-auto"
                    style={{
                        backgroundColor: getLayoutColorAlpha('toc-bg', '85, 85, 85', 0.6),
                        borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.3)
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header */}
                    <div className="h-[7cqw] flex items-center justify-between px-[2cqw] border-b shrink-0" style={{ borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.2) }}>
                        <span className="text-[1.8cqw] font-bold" style={{ color: getLayoutColor('toc-text', '#555555'), opacity: (layoutColorsArray.find(c => c && c.id === 'toc-text')?.opacity ?? 100) / 100 }}>
                            Thumbnails
                        </span>
                        <button onClick={() => setShowThumbnailBarMemo?.(false)} className="transition-colors" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: ((layoutColorsArray.find(c => c && c.id === 'toc-icon')?.opacity ?? 100) / 100) * 0.8 }}>
                            <Icon icon="lucide:x" className="w-[2cqw] h-[2cqw]" />
                        </button>
                    </div>

                    {/* Thumbnail Items List - Single column for landscape, 2 Column Grid for portrait */}
                    <div ref={thumbScrollRef} className="flex-1 overflow-y-auto px-[1.5cqw] py-[1.5cqw] scroll-py-[1.5cqw]" style={{ scrollbarWidth: 'none' }}>
                        {(() => {
                            const hasDoubleSpread = spreads.some(s => s.pages.length > 1);
                            const uniformSpreadCount = hasDoubleSpread ? 2 : 1;

                            const { selectedOutlineColor, hoverOutlineColor } = (() => {
                                const arr = Array.isArray(layoutColorsArray) ? layoutColorsArray : [];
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

                            const renderThumbnailCard = (spread, idx, keyPrefix, baseHeightCqw, maxSpreadWidthCqw) => {
                                const isSelected = spread.indices.includes(currentPage);
                                const isProgressHovered = Boolean(
                                    progressHover.visible &&
                                    progressHover.spread &&
                                    progressHover.spread.indices[0] === spread.indices[0]
                                );
                                const { scale } = getSpreadMetrics({
                                    baseHeightCqw,
                                    maxSpreadWidthCqw,
                                    pagesInSpread: spread.pages.length,
                                    capByPagesInSpread: !hasDoubleSpread
                                });
                                const cardBoxShadow = isProgressHovered
                                    ? `0 0 0 2.5px ${hoverOutlineColor}, 0 10px 24px rgba(0, 0, 0, 0.32)`
                                    : isSelected
                                        ? `0 0 0 2px ${selectedOutlineColor}, 0 4px 12px rgba(0, 0, 0, 0.18)`
                                        : undefined;
                                return (
                                    <div
                                        key={`${keyPrefix}-${idx}`}
                                        data-index={idx}
                                        className={`w-full bg-white rounded-[0.8cqw] flex flex-col cursor-pointer transition-all duration-200 p-[0.4cqw] shadow-[0_0.2cqw_0.6cqw_rgba(0,0,0,0.08)] hover:shadow-[0_0.4cqw_1cqw_rgba(0,0,0,0.15)] ${isProgressHovered ? 'scale-[1.05] relative z-10' : ''}`}
                                        style={cardBoxShadow ? { boxShadow: cardBoxShadow } : undefined}
                                        onClick={() => {
                                            if (bookRef?.current?.pageFlip) {
                                                bookRef.current.pageFlip().turnToPage(spread.indices[0]);
                                            } else if (onPageClick) {
                                                onPageClick(spread.indices[0]);
                                            }
                                            setShowThumbnailBarMemo?.(false);
                                        }}
                                    >
                                        <div
                                            className="rounded-[0.5cqw] overflow-hidden bg-white mb-[0.3cqw] ring-1 ring-gray-100/50 flex items-center justify-center"
                                            style={{ aspectRatio: `${pageRatio * uniformSpreadCount} / 1` }}
                                        >
                                            <div className="flex gap-0 w-full h-full justify-center">
                                                {spread.pages.map((page, pIdx) => (
                                                    <div
                                                        key={pIdx}
                                                        className={`flex-1 ${hasDoubleSpread ? 'max-w-[50%]' : 'max-w-full'} flex min-w-0 h-full ${spread.pages.length > 1 ? 'border-r border-gray-200/80 last:border-r-0' : hasDoubleSpread ? 'border-x border-gray-200/60' : ''}`}
                                                    >
                                                        <PageThumbnail
                                                            html={page.html || page.content}
                                                            index={spread.indices[pIdx]}
                                                            scale={scale}
                                                            baseWidth={pageWidth}
                                                            baseHeight={pageHeight}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex justify-center pb-[0.2cqw]">
                                            <span className="text-[1.1cqw] font-medium text-[#555555]">
                                                {spread.label}
                                            </span>
                                        </div>
                                    </div>
                                );
                            };

                            if (isLandscapeBook) {
                                return (
                                    <div className="flex flex-col gap-[1.2cqw] items-center">
                                        {spreads.map((spread, idx) => renderThumbnailCard(spread, idx, 's', 20, 22))}
                                    </div>
                                );
                            }

                            return (
                                <div className="flex gap-[1cqw]">
                                    {/* Left Column */}
                                    <div className="flex-1 flex flex-col gap-[1.2cqw] min-w-0 items-center">
                                        {spreads.map((spread, origIdx) => ({ spread, origIdx })).filter(({ origIdx }) => origIdx % 2 === 0).map(({ spread, origIdx }) => renderThumbnailCard(spread, origIdx, 'l', 12, 10.2))}
                                    </div>

                                    {/* Right Column */}
                                    <div className="flex-1 flex flex-col gap-[1.2cqw] min-w-0 pt-[3cqw] items-center">
                                        {spreads.map((spread, origIdx) => ({ spread, origIdx })).filter(({ origIdx }) => origIdx % 2 !== 0).map(({ spread, origIdx }) => renderThumbnailCard(spread, origIdx, 'r', 12, 10.2))}
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                </div>
            )}

            {/* TOC Popup */}
            {showTOC && !showThumbnailBar && !showSoundPopup && !showGalleryPopup && !isShareOpen && (
                <div 
                    className="absolute left-[7cqw] bottom-[7.5%] top-[14cqw] w-[26cqw] rounded-t-[1.5cqw] z-[100] flex flex-col shadow-[-10px_0px_40px_rgba(0,0,0,0.15)] overflow-hidden border-t-[0.1cqw] border-l-[0.1cqw] border-r-[0.1cqw] backdrop-blur-md pointer-events-auto"
                    style={{
                        backgroundColor: getLayoutColorAlpha('toc-bg', '85, 85, 85', 0.6),
                        borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.3)
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="h-[7cqw] flex items-center justify-between px-[2cqw] border-b shrink-0" style={{ borderColor: getLayoutColorAlpha('toc-text', '85, 85, 85', 0.2) }}>
                        <span className="text-[1.8cqw] font-bold" style={{ color: getLayoutColor('toc-text', '#555555'), opacity: (layoutColorsArray.find(c => c && c.id === 'toc-text')?.opacity ?? 100) / 100 }}>Table of Contents</span>
                        <button onClick={() => { setShowTOCMemo?.(false); setTocSearchQuery(''); }} className="transition-colors" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: ((layoutColorsArray.find(c => c && c.id === 'toc-icon')?.opacity ?? 100) / 100) * 0.6 }}>
                            <Icon icon="lucide:x" className="w-[2cqw] h-[2cqw]" />
                        </button>
                    </div>

                    {/* Search Box */}
                    {settings?.tocSettings?.addSearch !== false && (
                        <div className="px-[1.5cqw] py-[1.2cqw] border-b" style={{ borderColor: 'rgba(0,0,0,0.05)' }}>
                            <div
                                className="flex items-center rounded-[0.6cqw] px-[1cqw] py-[0.6cqw] border group transition-all"
                                style={{
                                    backgroundColor: 'rgba(0,0,0,0.05)',
                                    borderColor: 'rgba(0,0,0,0.05)'
                                }}
                            >
                                <Icon icon="lucide:search" className="w-[1.4cqw] h-[1.4cqw]" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: ((layoutColorsArray.find(c => c && c.id === 'toc-icon')?.opacity ?? 100) / 100) * 0.4 }} />
                                <input
                                    type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                                    value={tocSearchQuery}
                                    onChange={(e) => setTocSearchQuery(e.target.value)}
                                    placeholder="Search in TOC..."
                                    className="bg-transparent border-0 outline-none text-[1.2cqw] ml-[0.8cqw] w-full font-sans"
                                    style={{ color: getLayoutColor('toc-text', '#555555'), opacity: (layoutColorsArray.find(c => c && c.id === 'toc-text')?.opacity ?? 100) / 100 }}
                                />
                                {tocSearchQuery && (
                                    <button onClick={() => setTocSearchQuery('')} style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: ((layoutColorsArray.find(c => c && c.id === 'toc-icon')?.opacity ?? 100) / 100) * 0.4 }}>
                                        <Icon icon="lucide:x" className="w-[1.2cqw] h-[1.2cqw]" />
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
                        <div className="p-[1.5cqw] flex flex-col">
                            {settings?.tocSettings?.content?.length > 0 ? (
                                <div className="flex flex-col gap-[0.8cqw]">
                                    {settings.tocSettings.content
                                        .filter(item => {
                                            if (!tocSearchQuery) return true;
                                            const matchMain = item.title?.toLowerCase().includes(tocSearchQuery.toLowerCase());
                                            const matchSub = item.subheadings?.some(sub => sub.title?.toLowerCase().includes(tocSearchQuery.toLowerCase()));
                                            return matchMain || matchSub;
                                        })
                                        .map((item, idx) => (
                                            <div key={idx} className="flex flex-col mb-[0.8cqw]">
                                                <div
                                                    className="flex items-center justify-between py-[0.8cqw] px-[1cqw] hover:bg-white/10 rounded-[0.6cqw] cursor-pointer transition-all group"
                                                    style={{ color: getLayoutColor('toc-text', '#555555'), opacity: (layoutColorsArray.find(c => c && c.id === 'toc-text')?.opacity ?? 100) / 100 }}
                                                    onClick={() => {
                                                        if (bookRef?.current?.pageFlip) {
                                                            bookRef.current.pageFlip().turnToPage(item.page - 1);
                                                        } else if (onPageClick) {
                                                            onPageClick(item.page - 1);
                                                        }
                                                        setShowTOCMemo?.(false);
                                                        setTocSearchQuery('');
                                                    }}
                                                >
                                                    <div className="flex items-center gap-[0.6cqw] truncate pr-[0.8cqw]">
                                                        {settings.tocSettings?.addSerialNumberToHeading !== false && (
                                                            <span className="text-[1.2cqw] font-bold opacity-40 shrink-0">{idx + 1}.</span>
                                                        )}
                                                        <span className="text-[1.2cqw] font-semibold group-hover:opacity-100 truncate opacity-90">
                                                            {item.title}
                                                        </span>
                                                    </div>
                                                    {settings.tocSettings?.addPageNumber !== false && (
                                                        <span className="text-[1.2cqw] font-bold opacity-40 group-hover:opacity-80 tabular-nums">
                                                            {(() => {
                                                                const num = parseInt(String(item.page || '').replace(/\D/g, ''), 10);
                                                                if (isNaN(num)) return '';
                                                                return num < 10 ? `0${num}` : `${num}`;
                                                            })()}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.subheadings && item.subheadings.length > 0 && (
                                                    <div className="flex flex-col mt-[0.2cqw]">
                                                        {item.subheadings
                                                            .filter(sub => !tocSearchQuery || sub.title?.toLowerCase().includes(tocSearchQuery.toLowerCase()))
                                                            .map((sub, sIdx) => (
                                                                <div
                                                                    key={sIdx}
                                                                    className="flex items-center justify-between py-[0.6cqw] px-[1cqw] hover:bg-white/10 rounded-[0.6cqw] cursor-pointer transition-all group"
                                                                    style={{ color: getLayoutColor('toc-text', '#555555'), opacity: (layoutColorsArray.find(c => c && c.id === 'toc-text')?.opacity ?? 100) / 100 }}
                                                                    onClick={() => {
                                                                        const p = parseInt(String(sub.page || '').replace(/\D/g, ''), 10);
                                                                        if (!isNaN(p) && p >= 1) {
                                                                            if (bookRef?.current?.pageFlip) {
                                                                                bookRef.current.pageFlip().turnToPage(p - 1);
                                                                            } else if (onPageClick) {
                                                                                onPageClick(p - 1);
                                                                            }
                                                                        }
                                                                        setShowTOCMemo?.(false);
                                                                        setTocSearchQuery('');
                                                                    }}
                                                                >
                                                                    <div className="flex items-center gap-[0.6cqw] truncate pr-[0.8cqw] pl-[1cqw]">
                                                                        {settings.tocSettings?.addSerialNumberToSubheading !== false && (
                                                                            <span className="text-[1.1cqw] font-bold opacity-30 shrink-0">{idx + 1}.{sIdx + 1}</span>
                                                                        )}
                                                                        <span className="text-[1.1cqw] font-medium opacity-70 group-hover:opacity-100 truncate">
                                                                            {sub.title}
                                                                        </span>
                                                                    </div>
                                                                    {settings.tocSettings?.addPageNumber !== false && (
                                                                        <span className="text-[1.1cqw] font-semibold opacity-30 group-hover:opacity-60 tabular-nums">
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
                                <div className="flex flex-col items-center justify-center py-[10cqw] opacity-30 select-none">
                                    <Icon icon="ph:list-bullets-bold" className="w-[4cqw] h-[4cqw] mb-[1.5cqw]" style={{ color: getLayoutColor('toc-icon', '#555555'), opacity: (layoutColorsArray.find(c => c && c.id === 'toc-icon')?.opacity ?? 100) / 100 }} />
                                    <span className="text-[1.4cqw] font-bold" style={{ color: getLayoutColor('toc-text', '#555555'), opacity: (layoutColorsArray.find(c => c && c.id === 'toc-text')?.opacity ?? 100) / 100 }}>No Table of Contents</span>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
            
            {/* Top Bar - Floating/Transparent */}
            <div className="absolute top-[2cqw] left-[2cqw] right-[2cqw] flex items-center justify-between z-20 pointer-events-none">
                {/* Search Bar */}
                {(settings?.interaction?.search ?? true) && !isPdfProject ? (
                    <div 
                        className="pointer-events-auto flex items-center border rounded-[0.5cqw] px-[1cqw] py-[0.6cqw] w-[20cqw] backdrop-blur-md shadow-sm"
                        style={{
                            backgroundColor: getLayoutColorAlpha('search-bg-v2', '102, 102, 102', 0.8),
                            borderColor: getLayoutColorAlpha('search-text-v1', '255, 255, 255', 0.25)
                        }}
                    >
                        <Icon icon="lucide:search" className="w-[1.5cqw] h-[1.5cqw] shrink-0" style={{ color: getLayoutColorAlpha('search-text-v1', '255, 255, 255', 0.75) }} />
                        <input 
                            type="text" 
                            placeholder="Quick Search..." 
                            value={searchQuery}
                            onChange={(e) => setSearchQuery?.(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleQuickSearch?.(searchQuery)}
                            className="bg-transparent outline-none border-none text-[1.2cqw] ml-[0.5cqw] w-full placeholder:text-current placeholder:opacity-70 font-medium" 
                            style={{ color: getLayoutColorRgba('search-text-v1', '255, 255, 255') }}
                        />
                    </div>
                ) : (
                    <div className="w-[20cqw]" />
                )}
                {/* Title */}
                <div className="text-white font-bold text-[1.8cqw] tracking-wide filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.1)]">
                    {/* bookName hidden */}
                </div>
                {/* Right: Brand Logo */}
                <div className="w-[20cqw] flex justify-end items-center pointer-events-auto">
                    <BrandLogo
                        logoSettings={logoSettings}
                        settings={settings}
                        isTablet={true}
                        theme="gray"
                    />
                </div>
            </div>

            {/* Middle Content Area */}
            <div className="flex-1 min-h-0 w-full relative flex items-center justify-center overflow-hidden">
                {/* Left Chevron */}
                {(settings?.navigation?.nextPrevButtons ?? true) && (
                    <button 
                        onClick={() => bookRef?.current?.pageFlip()?.flipPrev()}
                        className="absolute left-[8cqw] z-10 p-[1cqw] transition-colors"
                        style={{ color: getLayoutColorRgba('bottom-toolbar-bg', '85, 85, 85') }}
                    >
                        <Icon icon="lucide:chevron-left" className="w-[3cqw] h-[4cqw]" />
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
                        className="absolute right-[8cqw] z-10 p-[1cqw] transition-colors"
                        style={{ color: getLayoutColorRgba('bottom-toolbar-bg', '85, 85, 85') }}
                    >
                        <Icon icon="lucide:chevron-right" className="w-[3cqw] h-[4cqw]" />
                    </button>
                )}

                {/* Left Vertical Toolbar */}
                <div 
                    className="absolute left-[1.5cqw] top-1/2 -translate-y-1/2 rounded-[1.2cqw] flex flex-col items-center py-[1.8cqw] gap-[1.8cqw] z-[70] shadow-lg px-[1.2cqw]"
                    style={{ 
                        backgroundColor: getLayoutColorRgba('toolbar-bg', '85, 85, 85'),
                        color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255')
                    }}
                >
                    {(settings?.navigation?.tableOfContents ?? true) && (
                        <button onClick={() => { const wasOpen = showTOC; closeAllPopups(); if (!wasOpen) setShowTOCMemo?.(true); }} className={`hover:opacity-80 active:scale-95 transition-transform relative group flex flex-col items-center justify-center ${showTOC ? 'opacity-70' : ''}`} style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>
                            <Icon icon="fluent:text-bullet-list-24-filled" className="w-[2.4cqw] h-[2.4cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>TOC</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute left-[calc(100%+0.8cqw)] top-1/2 -translate-y-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    TOC
                                    <div className="absolute right-[100%] top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.4cqw] border-t-[0.4cqw] border-b-[0.4cqw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.navigation?.pageThumbnails ?? true) && (
                        <button onClick={() => { const wasOpen = showThumbnailBar; if (!wasOpen) hideProgressHover(); closeAllPopups(); if (!wasOpen) setShowThumbnailBarMemo?.(true); }} className={`hover:opacity-80 active:scale-95 transition-transform relative group flex flex-col items-center justify-center ${showThumbnailBar ? 'opacity-70' : ''}`} style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>
                            <Icon icon="ph:squares-four-fill" className="w-[2.4cqw] h-[2.4cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Thumbnails</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute left-[calc(100%+0.8cqw)] top-1/2 -translate-y-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Thumbnails
                                    <div className="absolute right-[100%] top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.4cqw] border-t-[0.4cqw] border-b-[0.4cqw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.toolbar?.gallery ?? settings?.interaction?.gallery ?? true) && (
                        <button 
                            onClick={() => {
                                const wasOpen = showGalleryPopup;
                                closeAllPopups();
                                if (!wasOpen) setShowGalleryPopupMemo?.(true);
                            }} 
                            className={`hover:opacity-80 active:scale-95 transition-transform relative group flex flex-col items-center justify-center ${showGalleryPopup ? 'opacity-70' : ''}`}
                            style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}
                        >
                            <Icon icon="clarity:image-gallery-solid" className="w-[2.4cqw] h-[2.4cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Gallery</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute left-[calc(100%+0.8cqw)] top-1/2 -translate-y-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Gallery
                                    <div className="absolute right-[100%] top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.4cqw] border-t-[0.4cqw] border-b-[0.4cqw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.audio?.backgroundAudio ?? settings?.audio?.audio ?? settings?.media?.backgroundAudio ?? settings?.media?.audio ?? true) && (
                        <button onClick={() => { const wasOpen = showSoundPopup; closeAllPopups(); if (!wasOpen) setShowSoundPopupMemo?.(true); }} className={`hover:opacity-80 active:scale-95 transition-transform relative group flex flex-col items-center justify-center ${showSoundPopup ? 'opacity-70' : ''}`} style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>
                            <Icon icon="solar:music-notes-bold" className="w-[2.4cqw] h-[2.4cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Sound</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute left-[calc(100%+0.8cqw)] top-1/2 -translate-y-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Sound
                                    <div className="absolute right-[100%] top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.4cqw] border-t-[0.4cqw] border-b-[0.4cqw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}

                    {(settings?.interaction?.share ?? settings?.shareExport?.share ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-transform relative group flex flex-col items-center justify-center" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }} onClick={() => { closeAllPopups(); if (handleShare) handleShare(() => setIsShareOpen(true)); else setIsShareOpen(true); }}>
                            <Icon icon="mage:share-fill" className="w-[2.4cqw] h-[2.4cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Share</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute left-[calc(100%+0.8cqw)] top-1/2 -translate-y-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Share
                                    <div className="absolute right-[100%] top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.4cqw] border-t-[0.4cqw] border-b-[0.4cqw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.interaction?.download ?? settings?.shareExport?.download ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-transform relative group flex flex-col items-center justify-center" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }} onClick={() => { closeAllPopups(); handleDownload?.(); }}>
                            <Icon icon="meteor-icons:download" className="w-[2.4cqw] h-[2.4cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Download</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute left-[calc(100%+0.8cqw)] top-1/2 -translate-y-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Download
                                    <div className="absolute right-[100%] top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.4cqw] border-t-[0.4cqw] border-b-[0.4cqw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.interaction?.fullScreen ?? settings?.viewing?.fullScreen ?? true) && (
                        <button className="hover:opacity-80 active:scale-95 transition-transform relative group flex flex-col items-center justify-center" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }} onClick={() => { closeAllPopups(); handleFullScreen?.(); }}>
                            <Icon icon="lucide:fullscreen" className="w-[2.4cqw] h-[2.4cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Fullscreen</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute left-[calc(100%+0.8cqw)] top-1/2 -translate-y-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                                    Fullscreen
                                    <div className="absolute right-[100%] top-1/2 -translate-y-1/2 w-0 h-0 border-solid border-t-transparent border-b-transparent border-r-[0.4cqw] border-t-[0.4cqw] border-b-[0.4cqw]" style={{ borderRightColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                </div>

                {/* Page Counter Badge - Matching Layout 6 exactly */}
                {(settings?.navigation?.pageQuickAccess ?? true) && (
                    <div 
                        className="absolute right-[2cqw] bottom-[2cqw] rounded-[0.5cqw] px-[1.2cqw] py-[0.6cqw] shadow-lg z-20 border min-w-[7cqw] flex items-center justify-center transition-all duration-300"
                        style={{
                            backgroundColor: getLayoutColorRgba('toolbar-text-main', '255, 255, 255'),
                            borderColor: 'rgba(0,0,0,0.05)'
                        }}
                    >
                        <span className="text-[1.1cqw] font-bold" style={{ color: getLayoutColorRgba('bottom-toolbar-bg', '85, 85, 85') }}>Page </span>
                        <input
                            type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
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
                                    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= (pages?.length || pagesCount)) {
                                        if (bookRef?.current?.pageFlip) {
                                            bookRef.current.pageFlip().turnToPage(pageNum - 1);
                                        } else if (onPageClick) {
                                            onPageClick(pageNum - 1);
                                        }
                                    } else {
                                        setPageInputValue(String(currentPage + 1));
                                    }
                                    e.target.blur();
                                }
                            }}
                            onBlur={() => {
                                const pageNum = parseInt(pageInputValue, 10);
                                if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= (pages?.length || pagesCount)) {
                                    if (bookRef?.current?.pageFlip) {
                                        bookRef.current.pageFlip().turnToPage(pageNum - 1);
                                    } else if (onPageClick) {
                                        onPageClick(pageNum - 1);
                                    }
                                } else {
                                    setPageInputValue(String(currentPage + 1));
                                }
                            }}
                            className="text-[1.1cqw] mx-[0.4cqw] px-[0.3cqw] py-[0.15cqw] font-bold rounded-[0.3cqw] outline-none text-center transition-colors shadow-inner box-border"
                            style={{
                                width: `${Math.max(String(pageInputValue || '').length, String(pages?.length || pagesCount || 0).length) + 1.6}ch`,
                                minWidth: '3.2ch',
                                color: getLayoutColorRgba('bottom-toolbar-bg', '85, 85, 85'),
                                backgroundColor: getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.2),
                                border: `1px solid ${getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.35)}`
                            }}
                            onFocus={(e) => {
                                e.target.style.backgroundColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.3);
                                e.target.style.borderColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.6);
                            }}
                            onMouseOver={(e) => {
                                if (document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.25);
                                }
                            }}
                            onMouseOut={(e) => {
                                if (document.activeElement !== e.target) {
                                    e.target.style.backgroundColor = getLayoutColorAlpha('bottom-toolbar-bg', '85, 85, 85', 0.2);
                                }
                            }}
                        />
                        <span className="text-[1.1cqw] font-bold" style={{ color: getLayoutColorRgba('bottom-toolbar-bg', '85, 85, 85') }}> / {pagesCount}</span>
                    </div>
                )}
            </div>

            {/* Bottom Bar */}
            <div 
                className="w-full h-[7.5%] flex items-center justify-between px-[2cqw] flex-shrink-0 z-20 shadow-[0_-4px_10px_rgba(0,0,0,0.1)]"
                style={{ 
                    backgroundColor: getLayoutColorRgba('bottom-toolbar-bg', '85, 85, 85'),
                    color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255')
                }}
            >
                {/* Playback Controls */}
                <div className="flex items-center gap-[1.5cqw]">
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick && onPageClick(0)} className="hover:opacity-100 opacity-80 active:scale-95 transition-all relative group flex flex-col items-center justify-center" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>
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
                            className="hover:opacity-90 active:scale-95 transition-all relative group flex flex-col items-center justify-center" 
                            style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}
                            onClick={() => setIsPlaying?.(!isAutoFlipping)}
                        >
                            <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className="w-[1.6cqw] h-[1.6cqw]" />
                            {settings?.toolbar?.addTextBelowIcons && (
                                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>{isAutoFlipping ? 'Pause' : 'Play'}</span>
                            )}
                            {!settings?.toolbar?.addTextBelowIcons && (
                                <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                    {isAutoFlipping ? 'Pause' : 'Play'}
                                    <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                                </div>
                            )}
                        </button>
                    )}
                    {(settings?.navigation?.startEndNav ?? true) && (
                        <button onClick={() => onPageClick && onPageClick(pagesCount - 1)} className="hover:opacity-100 opacity-80 active:scale-95 transition-all relative group flex flex-col items-center justify-center" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>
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

                {/* Progress Bar */}
                <div
                    className="flex-1 mx-[4cqw] relative flex items-center cursor-pointer h-[2cqw] group"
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
                    <div className="w-full h-[0.2cqw] min-h-[2px] rounded-full overflow-hidden relative">
                        {/* Track Underlay */}
                        <div className="absolute inset-0 transition-colors duration-300" style={{ backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.3) }} />
                        {/* Progress Fill */}
                        <div className="absolute left-0 top-0 h-full transition-all duration-300" style={{ width: `${progressPercentage}%`, backgroundColor: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}></div>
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
                                            transform: progressHover.pageIndex === 0 ? 'translateX(-25%)' : 'translateX(-50%)'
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

                {/* Zoom Controls */}
                {(settings?.viewing?.zoom ?? settings?.toolbar?.zoom ?? true) && (
                    <div 
                        className="flex items-center rounded-[0.4cqw] border pl-[0.8cqw] pr-[0.4cqw] py-[0.4cqw] gap-[0.8cqw]"
                        style={{ 
                            backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.15),
                            borderColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.3)
                        }}
                    >
                        <button className="hover:opacity-100 opacity-80 relative group" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>
                            <Icon icon="ph:magnifying-glass-minus" className="w-[1.2cqw] h-[1.2cqw]" />
                            <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                Zoom Out
                                <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                            </div>
                        </button>
                        <span className="font-bold text-[1cqw]" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>100%</span>
                        <button className="hover:opacity-100 opacity-80 relative group" style={{ color: getLayoutColorRgba('toolbar-text-main', '255, 255, 255') }}>
                            <Icon icon="ph:magnifying-glass-plus" className="w-[1.2cqw] h-[1.2cqw]" />
                            <div className="absolute bottom-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)' }}>
                                Zoom In
                                <div className="absolute top-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-t-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderTopColor: 'rgba(10, 10, 12, 0.65)' }} />
                            </div>
                        </button>
                        <button 
                            className="font-bold text-[0.9cqw] px-[0.8cqw] py-[0.3cqw] rounded-[0.2cqw] ml-[0.3cqw] hover:opacity-90 transition-opacity relative group"
                            style={{ 
                                backgroundColor: getLayoutColorRgba('toolbar-text-main', '255, 255, 255'),
                                color: getLayoutColorRgba('bottom-toolbar-bg', '85, 85, 85')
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

            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                isTabletLayout={true}
                currentBook={currentBook || settings}
                activeLayout={activeLayout || '7'}
            />
        </div>
    );
};

export default TabletLayout6;
