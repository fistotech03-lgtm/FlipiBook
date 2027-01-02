import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Icon } from '@iconify/react';
import { motion, AnimatePresence } from 'framer-motion';
import TabletTableOfContentsPopup from './TabletTableOfContentsPopup';
import TabletLayoutSound from './TabletLayoutSound';
import ShareModal from '../../../ShareModal';
import BrandLogo from '../../common/BrandLogo';
import PageThumbnail from '../../common/PageThumbnail';
import useTabletThumbnailSize, { isPdfBook } from './useTabletThumbnailSize';
import useRadialRingTheme from '../../common/useRadialRingTheme';

const TabletLayout2 = ({ children, bookRef, currentPage, pages, offset = 0, onPageClick, settings, logoSettings, bookName = "Name of the Book", showSoundPopup, setShowSoundPopupMemo, showProfilePopup, setShowProfilePopupMemo, showGalleryPopup, setShowGalleryPopupMemo, handleShare, handleDownload, handleFullScreen, currentBook, activeLayout, searchQuery, setSearchQuery, handleQuickSearch, isAutoFlipping, setIsPlaying, currentZoom = 1, setCurrentZoom, handleZoomIn, handleZoomOut, resetZoom: propResetZoom, maxZoom = 2 }) => {
  const { containerRef: tabletContainerRef, pageWidth, pageHeight, getSpreadMetrics } = useTabletThumbnailSize(children);
  const isPdfProject = isPdfBook({ currentBook, settings, pages });
  const [localZoom, setLocalZoom] = useState(1);
  const activeZoom = currentZoom !== undefined ? currentZoom : localZoom;
  const effectiveMaxZoom = Math.min(2, Math.max(1, Number(maxZoom ?? settings?.viewing?.zoomSettings?.maximumZoom ?? settings?.toolbar?.maximumZoom ?? 2) || 2));

  const zoomIn = () => {
    if (handleZoomIn) {
      handleZoomIn();
    } else if (setCurrentZoom) {
      setCurrentZoom(prev => Math.min(Math.round(((prev || 1) + 0.1) * 100) / 100, effectiveMaxZoom));
    } else {
      setLocalZoom(prev => Math.min(Math.round((prev + 0.1) * 100) / 100, effectiveMaxZoom));
    }
  };

  const zoomOut = () => {
    if (handleZoomOut) {
      handleZoomOut();
    } else if (setCurrentZoom) {
      setCurrentZoom(prev => Math.max(prev - 0.1, 0.5));
    } else {
      setLocalZoom(prev => Math.max(prev - 0.1, 0.5));
    }
  };

  const resetZoom = () => {
    if (propResetZoom) {
      propResetZoom();
    } else if (setCurrentZoom) {
      setCurrentZoom(1);
    } else {
      setLocalZoom(1);
    }
  };
  const [inputPage, setInputPage] = useState((currentPage || 0) + 1);
  const [showTOC, setShowTOC] = useState(false);

  const textFont = settings?.navigation?.addTextToIconsSettings?.font || settings?.addTextToIconsSettings?.font || settings?.toolbar?.textProperties?.font || 'Arial';

  useEffect(() => {
    if (settings?.navigation?.tableOfContents === false) {
      setShowTOC(false);
    }
  }, [settings?.navigation?.tableOfContents]);

  const [isShareOpen, setIsShareOpen] = useState(false);

  const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery || '');
  const [recommendations, setRecommendations] = useState([]);

  const [activePopup, setActivePopup] = useState(null);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [hoveredDotIdx, setHoveredDotIdx] = useState(null);
  const isDotScrubbingRef = useRef(false);
  const skipNextDotClickRef = useRef(false);
  const [radialScroll, setRadialScroll] = useState(0);
  const radialWheelAccumRef = useRef(0);
  const radialWheelLastTimeRef = useRef(0);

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

  const activeSpreadIdx = useMemo(() => {
    return spreads.findIndex(s => s.indices.includes(currentPage));
  }, [spreads, currentPage]);

  const radialConfig = useMemo(() => {
    if (!spreads || spreads.length === 0) return { displaySpreads: [], angleStep: 360 / 14, useWindowedDial: false };
    // Never duplicate spreads: show only the real spreads from the book.
    // Keep fixed 14-slot angular spacing so wedges always have consistent size and never overlap.
    const displaySpreads = spreads;
    const useWindowedDial = displaySpreads.length > 14;
    const angleStep = 360 / 14;
    return { displaySpreads, angleStep, useWindowedDial };
  }, [spreads]);

  const { displaySpreads, angleStep, useWindowedDial } = radialConfig;

  useEffect(() => {
    if (activePopup === 'thumbnails') {
      setRadialScroll(0);
      radialWheelAccumRef.current = 0;
    }
  }, [activePopup]);

  useEffect(() => {
    setRadialScroll(0);
    radialWheelAccumRef.current = 0;
  }, [activeSpreadIdx]);

  const applyRadialStep = (shift) => {
    const total = spreads?.length || 0;
    if (total <= 1) return;
    const safeActive = Math.max(0, activeSpreadIdx);
    setRadialScroll(prev => {
      const next = prev + shift;
      if (useWindowedDial) return next;
      const minScroll = -safeActive;
      const maxScroll = (total - 1) - safeActive;
      return Math.max(minScroll, Math.min(maxScroll, next));
    });
  };

  const handleRadialWheel = (e) => {
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();

    const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    if (!delta) return;

    const now = performance.now();
    if (now - radialWheelLastTimeRef.current > 180) {
      radialWheelAccumRef.current = 0;
    }
    radialWheelLastTimeRef.current = now;

    // Discrete mouse wheel notch (>= 50px in one event): step cleanly by 1 wedge
    if (Math.abs(delta) >= 50) {
      radialWheelAccumRef.current = 0;
      applyRadialStep(delta > 0 ? 1 : -1);
      return;
    }

    // Continuous touchpad micro-deltas: reset accumulator on direction reversal and step per 60px
    if ((radialWheelAccumRef.current > 0 && delta < 0) || (radialWheelAccumRef.current < 0 && delta > 0)) {
      radialWheelAccumRef.current = 0;
    }
    radialWheelAccumRef.current += delta;

    const TOUCHPAD_THRESHOLD = 60;
    if (Math.abs(radialWheelAccumRef.current) >= TOUCHPAD_THRESHOLD) {
      const step = radialWheelAccumRef.current > 0 ? 1 : -1;
      radialWheelAccumRef.current -= step * TOUCHPAD_THRESHOLD;
      applyRadialStep(step);
    }
  };

  useEffect(() => {
    setInputPage((currentPage || 0) + 1);
  }, [currentPage]);

  useEffect(() => {
    setLocalSearchQuery(searchQuery || '');
  }, [searchQuery]);

  const layoutColors = settings?.Layouts?.layoutColors || settings?.layoutColors;
  const layoutColorsArray = Array.isArray(layoutColors) ? layoutColors : (layoutColors?.[activeLayout] || []);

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
      if (colorObj && colorObj.hex) {
        const hex = colorObj.hex.replace('#', '');
        const r = parseInt(hex.length === 3 ? hex.charAt(0) + hex.charAt(0) : hex.substring(0, 2), 16);
        const g = parseInt(hex.length === 3 ? hex.charAt(1) + hex.charAt(1) : hex.substring(2, 4), 16);
        const b = parseInt(hex.length === 3 ? hex.charAt(2) + hex.charAt(2) : hex.substring(4, 6), 16);
        if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
          return `rgba(${r}, ${g}, ${b}, ${alpha})`;
        }
      }
    }
    return `rgba(var(--${id}-rgb, ${defaultRgb}), ${alpha})`;
  };

  const ringTheme = useRadialRingTheme(tabletContainerRef, {
    dropdownBg: getLayoutColor('dropdown-bg', '#555555'),
    dropdownText: getLayoutColor('dropdown-text', '#FFFFFF'),
    toolbarBg: getLayoutColor('toolbar-bg', '#625FA2'),
  });

  const handlePageInputSubmit = (e) => {
    if (e.key === 'Enter' || e.type === 'blur') {
      let targetPage = parseInt(inputPage);
      const totalPages = Array.isArray(pages) ? pages.length : pages || 12;

      if (isNaN(targetPage)) {
        setInputPage((currentPage || 0) + 1);
        return;
      }
      if (targetPage < 1) targetPage = 1;
      if (targetPage > totalPages) targetPage = totalPages;

      setInputPage(targetPage);

      if (bookRef?.current?.pageFlip) {
        bookRef.current.pageFlip().turnToPage(targetPage - 1);
      }
    }
  };

  const totalPages = Array.isArray(pages) ? pages.length : pages || 12;

  return (
    <div
      ref={tabletContainerRef}
      className="relative w-full h-full flex flex-col font-sans overflow-hidden "
      style={{ containerType: 'inline-size' }}
    >
      <div id="tablet-download-portal" className="absolute inset-0 z-[60] pointer-events-none"></div>
      {/* Top Bar */}
      <div className="w-full h-[7.5%] flex items-center px-[2cqw] flex-shrink-0 z-20 shadow-sm relative" style={{ backgroundColor: getLayoutColor('toolbar-bg', '#625FA2') }}>

        {/* Left: Search Bar */}
        <div className="flex-1 flex justify-start h-full items-center relative">
          {(settings?.interaction?.search ?? true) && !isPdfProject && (
            <div className="relative w-[22cqw] h-[55%] rounded-[1.5cqw] flex items-center px-[1cqw] group border border-transparent transition-all duration-300 z-20" style={{ backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
              <style>{`
                #quick-search-tablet-${activeLayout}::placeholder {
                    color: ${getLayoutColor('toolbar-bg', '#555555')} !important;
                    opacity: 0.8;
                }
            `}</style>
              <Icon icon="lucide:search" className="w-[1.4cqw] h-[1.4cqw]" style={{ color: getLayoutColor('toolbar-bg', '#555555'), opacity: 0.8 }} />
              <input
                type="text" autoComplete="off" spellCheck="false" autoCorrect="off"
                id={`quick-search-tablet-${activeLayout}`}
                placeholder="Quick Search..."
                value={localSearchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setLocalSearchQuery(val);

                  if (val.length >= 1) {
                    const results = [];
                    const lowerQuery = val.toLowerCase();
                    const uniqueMatches = new Set();

                    if (!isPdfProject && Array.isArray(pages)) {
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
                    }
                  } else {
                    setRecommendations([]);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setSearchQuery(localSearchQuery);
                    if (handleQuickSearch) handleQuickSearch(localSearchQuery);
                    setRecommendations([]);
                  }
                }}
                className="bg-transparent border-0 outline-none focus:outline-none focus:ring-0 w-full h-full text-[1.2cqw] ml-[0.8cqw] font-medium"
                style={{ color: getLayoutColor('toolbar-bg', '#555555') }}
              />
            </div>
          )}

          {/* Detached Recommendations Dropdown with extended top height behind search bar */}
          {recommendations.length > 0 && (
            <div
              className="absolute top-[50%] left-0 w-[22cqw] animate-in fade-in slide-in-from-top-1 duration-200 transition-all z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="rounded-b-[1.5cqw] px-[1cqw] pb-[0.5cqw] pt-[3cqw] border border-transparent relative overflow-hidden"
                style={{ backgroundColor: getLayoutColor('dropdown-text', '#FFFFFF') }}
              >
                <div className="relative z-10 rounded-[1cqw] overflow-hidden">
                  <div className="rounded-[1cqw] overflow-hidden" style={{ backgroundColor: getLayoutColor('dropdown-bg', '#555555') }}>
                    <div className="flex flex-col py-[0.5cqw]">
                      {recommendations.map((rec, idx) => (
                        <button
                          key={`${rec.word}-${rec.pageNumber}-${idx}`}
                          className="flex items-center justify-between px-[1cqw] py-[0.8cqw] hover:opacity-70 transition-opacity group"
                          onClick={() => {
                            onPageClick(rec.pageNumber - 1);
                            const fullQuery = rec.word + (rec.context ? ' ' + rec.context : '');
                            setLocalSearchQuery(fullQuery);
                            setSearchQuery(fullQuery);
                            setRecommendations([]);
                          }}
                        >
                          <div className="flex flex-col items-start overflow-hidden flex-1 mr-[1cqw]">
                            <span className="text-[1cqw] opacity-90 group-hover:opacity-100 truncate w-full text-left">
                              <span className="font-bold mr-[0.5cqw]" style={{ color: getLayoutColor('dropdown-text', '#FFFFFF'), fontWeight: 800 }}>{rec.word}</span>
                              {rec.context && <span className="font-normal opacity-70" style={{ color: getLayoutColor('dropdown-text', '#FFFFFF') }}>{rec.context}</span>}
                            </span>
                          </div>
                          <span
                            className="text-[0.9cqw] font-bold opacity-60 tabular-nums shrink-0"
                            style={{ color: getLayoutColor('dropdown-text', '#FFFFFF') }}
                          >{rec.pageNumber < 10 ? `0${rec.pageNumber}` : rec.pageNumber}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Center: Icons */}
        <div className="flex-none flex items-center gap-[2cqw] absolute left-1/2 -translate-x-1/2" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
          {/* TOC */}
          {(settings?.navigation?.tableOfContents ?? true) && (
            <button
              className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={() => {
                setShowSoundPopupMemo?.(false);
                setShowProfilePopupMemo?.(false);
                setShowTOC(!showTOC);
              }}
            >
              <Icon icon="fluent:text-bullet-list-24-filled" className="w-[1.6cqw] h-[1.6cqw]" />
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
          {/* Thumbnails */}
          {(settings?.navigation?.pageThumbnails ?? true) && (
            <button
              className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setActivePopup(activePopup === 'thumbnails' ? null : 'thumbnails');
                setShowTOC(false);
                setShowSoundPopupMemo?.(false);
                setShowProfilePopupMemo?.(false);
              }}
            >
              <Icon icon="ph:squares-four-fill" className="w-[1.6cqw] h-[1.6cqw]" />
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
          {/* Gallery */}
          {(settings?.toolbar?.gallery ?? settings?.interaction?.gallery ?? true) && (
            <button
              className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setShowTOC(false);
                setShowSoundPopupMemo?.(false);
                setShowProfilePopupMemo?.(false);
                setShowGalleryPopupMemo?.(!showGalleryPopup);
              }}
              style={{ opacity: showGalleryPopup ? 0.7 : 1 }}
            >
              <Icon icon="clarity:image-gallery-solid" className="w-[1.6cqw] h-[1.6cqw]" />
              {settings?.toolbar?.addTextBelowIcons && (
                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Gallery</span>
              )}
              {!settings?.toolbar?.addTextBelowIcons && (
                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                  Gallery
                  <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                </div>
              )}
            </button>
          )}
          {/* Sound */}
          {(settings?.audio?.backgroundAudio ?? settings?.audio?.audio ?? settings?.media?.backgroundAudio ?? settings?.media?.audio ?? true) && (
            <button
              className="tablet-layout-2-sound-icon-anchor hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setShowTOC(false);
                setShowProfilePopupMemo?.(false);
                setShowSoundPopupMemo?.(!showSoundPopup);
              }}
              style={{ opacity: showSoundPopup ? 0.7 : 1 }}
            >
              <Icon icon="solar:music-notes-bold" className="w-[1.6cqw] h-[1.6cqw]" />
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
          {/* First Page */}
          {(settings?.navigation?.startEndNav ?? true) && (
            <button
              className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setShowTOC(false);
                setShowSoundPopupMemo?.(false);
                setShowProfilePopupMemo?.(false);
                if (onPageClick) onPageClick(0);
              }}
            >
              <Icon icon="ph:skip-back" className="w-[1.6cqw] h-[1.6cqw]" />
              {settings?.toolbar?.addTextBelowIcons && (
                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>First</span>
              )}
              {!settings?.toolbar?.addTextBelowIcons && (
                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                  First
                  <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                </div>
              )}
            </button>
          )}
          {/* Auto Flip */}
          {(settings?.media?.autoFlip ?? true) && (
            <button
              className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setIsPlaying?.(!isAutoFlipping);
              }}
            >
              <Icon icon={isAutoFlipping ? "ph:pause-fill" : "ph:play-fill"} className="w-[1.8cqw] h-[1.8cqw]" />
              {settings?.toolbar?.addTextBelowIcons && (
                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>{isAutoFlipping ? 'Pause' : 'Play'}</span>
              )}
              {!settings?.toolbar?.addTextBelowIcons && (
                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                  {isAutoFlipping ? 'Pause' : 'Play'}
                  <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                </div>
              )}
            </button>
          )}
          {/* Last Page */}
          {(settings?.navigation?.startEndNav ?? true) && (
            <button
              className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setShowTOC(false);
                setShowSoundPopupMemo?.(false);
                setShowProfilePopupMemo?.(false);
                const total = Array.isArray(pages) ? pages.length : (pages || 12);
                if (onPageClick) onPageClick(total - 1);
              }}
            >
              <Icon icon="ph:skip-forward" className="w-[1.6cqw] h-[1.6cqw]" />
              {settings?.toolbar?.addTextBelowIcons && (
                <span className="text-[0.8cqw] font-medium leading-tight mt-[0.2cqw] whitespace-nowrap" style={{ fontFamily: textFont }}>Last</span>
              )}
              {!settings?.toolbar?.addTextBelowIcons && (
                <div className="absolute top-[calc(100%+0.8cqw)] left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap pointer-events-none z-[9999]" style={{ background: 'rgba(10, 10, 12, 0.65)', backdropFilter: 'blur(20px)', border: '1px solid rgba(255, 255, 255, 0.15)', color: '#ffffff', padding: '0.3cqw 0.8cqw', borderRadius: '0.4cqw', fontSize: '0.85cqw', fontWeight: 600, boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)', fontFamily: textFont }}>
                  Last
                  <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 w-0 h-0 border-solid border-l-transparent border-r-transparent border-b-[0.4cqw] border-l-[0.4cqw] border-r-[0.4cqw]" style={{ borderBottomColor: 'rgba(10, 10, 12, 0.65)' }} />
                </div>
              )}
            </button>
          )}

          {/* Share */}
          {(settings?.interaction?.share ?? settings?.shareExport?.share ?? true) && (
            <button
              className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setShowTOC(false);
                setShowSoundPopupMemo?.(false);
                setShowProfilePopupMemo?.(false);
                if (handleShare) handleShare(() => setIsShareOpen(true));
                else setIsShareOpen(true);
              }}
            >
              <Icon icon="mage:share-fill" className="w-[1.6cqw] h-[1.6cqw]" />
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
          {/* Download */}
          {(settings?.interaction?.download ?? settings?.shareExport?.download ?? true) && (
            <button className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center" onClick={() => {
              if (handleDownload) {
                setShowTOC(false);
                setShowSoundPopupMemo?.(false);
                setShowProfilePopupMemo?.(false);
                handleDownload();
              }
            }}>
              <Icon icon="meteor-icons:download" className="w-[1.6cqw] h-[1.6cqw]" />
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
          {/* Fullscreen */}
          {(settings?.interaction?.fullScreen ?? settings?.viewing?.fullScreen ?? true) && (
            <button className="hover:text-gray-200 transition-colors relative group flex flex-col items-center justify-center" onClick={() => handleFullScreen?.()}>
              <Icon icon="lucide:fullscreen" className="w-[1.6cqw] h-[1.6cqw]" />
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
        <div className="flex-1 flex justify-end items-center pr-[1cqw]">
          <BrandLogo
            logoSettings={logoSettings}
            settings={settings}
            isTablet={true}
          />
        </div>
      </div>

      {showTOC && (
        <TabletTableOfContentsPopup
          variant="layout2"
          onClose={() => setShowTOC(false)}
          onNavigate={onPageClick}
          settings={settings}
        />
      )}

      {/* The React Portal targets for popups */}
      <div id="tablet-sound-portal" className="absolute inset-0 z-50 pointer-events-none"></div>
      <div id="tablet-profile-portal" className="absolute inset-0 z-50 pointer-events-none"></div>

      {/* Middle Content Area */}
      <div className="flex-1 min-h-0 w-full relative flex items-center justify-center overflow-hidden">

        {/* Left Chevron */}
        {(settings?.navigation?.nextPrevButtons ?? true) && (
          <button
            onClick={() => bookRef?.current?.pageFlip()?.flipPrev()}
            className={`absolute left-[3cqw] flex items-center justify-center transition-colors z-10 ${(!currentPage || currentPage === 0)
              ? 'opacity-30'
              : 'hover:opacity-80'
              }`}
            style={{ color: getLayoutColor('toolbar-bg', '#625FA2') }}
          >
            <Icon icon="lucide:chevron-left" className="w-[4cqw] h-[4cqw]" strokeWidth={1.5} />
          </button>
        )}

        {/* The Book */}
        <div className="absolute inset-0 w-full h-full flex items-center justify-center z-20 pointer-events-none overflow-hidden">
          <div
            style={{
              translate: `${offset}px 0`,
              transition: 'translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.3s ease-out',
              transformOrigin: 'center center'
            }}
            className={children ? "flex items-center justify-center shrink-0 pointer-events-auto" : "flex items-center justify-center w-full h-full pointer-events-auto"}
          >
            {children ? (
              children
            ) : (
              <div className="h-[90%] aspect-[1.4/1] bg-white shadow-[0_1cqw_4cqw_rgba(0,0,0,0.1)] flex flex-col items-center relative overflow-hidden">
                <div className="w-full h-full absolute inset-0 shadow-[inset_0_0_20px_rgba(0,0,0,0.05)] pointer-events-none"></div>
                <div className="w-px h-full bg-black/10 absolute left-1/2 -translate-x-1/2 shadow-[-5px_0_15px_rgba(0,0,0,0.1)]"></div>
              </div>
            )}
          </div>
        </div>

        {/* Right Chevron */}
        {(settings?.navigation?.nextPrevButtons ?? true) && (
          <button
            onClick={() => bookRef?.current?.pageFlip()?.flipNext()}
            className={`absolute right-[3cqw] flex items-center justify-center transition-colors z-10 ${(currentPage >= totalPages - 1)
              ? 'opacity-30'
              : 'hover:opacity-80'
              }`}
            style={{ color: getLayoutColor('toolbar-bg', '#625FA2') }}
          >
            <Icon icon="lucide:chevron-right" className="w-[4cqw] h-[4cqw]" strokeWidth={1.5} />
          </button>
        )}

        {/* Page Indicator Pill (Bottom Right) */}
        {(settings?.navigation?.pageQuickAccess ?? true) && (
          <div className="absolute bottom-[3cqw] right-[3cqw] px-[2cqw] py-[0.8cqw] rounded-[0.8cqw] shadow-sm font-bold text-[1.2cqw] flex items-center justify-center z-10" style={{ backgroundColor: getLayoutColor('toolbar-text-main', '#FFFFFF'), color: getLayoutColor('toolbar-bg', '#625FA2') }}>
            Page
            <input
              type="text"
              value={inputPage}
              onChange={(e) => setInputPage(e.target.value)}
              onKeyDown={handlePageInputSubmit}
              onBlur={handlePageInputSubmit}
              className="w-[2.5cqw] text-center bg-transparent outline-none mx-[0.2cqw]"
            />
            / {totalPages}
          </div>
        )}
      </div>

      {/* Bottom Bar */}
      <div className="w-full h-[6%] flex items-center justify-between px-[2cqw] flex-shrink-0 z-20 relative" style={{ backgroundColor: getLayoutColor('bottom-toolbar-bg', getLayoutColor('toolbar-bg', '#625FA2')) }}>

        {/* Left Text */}
        <div className="text-[1.2cqw] font-semibold tracking-wide" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>{/* {bookName} */}</div>

        {/* Center Dots */}
        <div
          className="flex items-center justify-center gap-[0.8cqw] absolute left-1/2 -translate-x-1/2 h-full"
          style={{ touchAction: 'none' }}
          onPointerMove={(e) => {
            if (!isDotScrubbingRef.current) return;
            const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-tablet-dot-idx]');
            if (el) {
              const idx = Number(el.getAttribute('data-tablet-dot-idx'));
              if (!Number.isNaN(idx)) setHoveredDotIdx(idx);
            }
          }}
          onPointerUp={(e) => {
            if (!isDotScrubbingRef.current) return;
            isDotScrubbingRef.current = false;
            const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-tablet-dot-idx]');
            const idx = el ? Number(el.getAttribute('data-tablet-dot-idx')) : hoveredDotIdx;
            setHoveredDotIdx(null);
            if (idx !== null && !Number.isNaN(idx) && spreads[idx]) {
              skipNextDotClickRef.current = true;
              const targetIdx = spreads[idx].indices[0];
              if (onPageClick) onPageClick(targetIdx);
              else bookRef?.current?.pageFlip()?.turnToPage(targetIdx);
            }
          }}
          onPointerCancel={() => {
            isDotScrubbingRef.current = false;
            setHoveredDotIdx(null);
          }}
        >
          {spreads.map((spread, sIdx) => {
            const isActive = sIdx === activeSpreadIdx;

            return (
              <div
                key={sIdx}
                data-tablet-dot-idx={sIdx}
                className="relative flex items-center justify-center h-full px-[0.15cqw] cursor-pointer"
                onMouseEnter={() => setHoveredDotIdx(sIdx)}
                onMouseLeave={() => {
                  if (!isDotScrubbingRef.current) setHoveredDotIdx(null);
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse') return;
                  isDotScrubbingRef.current = true;
                  setHoveredDotIdx(sIdx);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (skipNextDotClickRef.current) {
                    skipNextDotClickRef.current = false;
                    return;
                  }
                  if (onPageClick) onPageClick(spread.indices[0]);
                  else bookRef?.current?.pageFlip()?.turnToPage(spread.indices[0]);
                }}
              >
                <div
                  className={`h-[0.65cqw] rounded-full transition-all duration-200 ${isActive ? 'w-[2.2cqw]' : 'w-[0.65cqw]'}`}
                  style={{
                    backgroundColor: isActive
                      ? getLayoutColor('toolbar-text-main', '#FFFFFF')
                      : getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.4)
                  }}
                />

                {/* Hover / Touch Pagination Box */}
                <AnimatePresence>
                  {activePopup !== 'thumbnails' && hoveredDotIdx === sIdx && (() => {
                    const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                      baseHeightCqw: 6.5,
                      maxSpreadWidthCqw: 19,
                      pagesInSpread: spread.pages.length
                    });
                    const { totalWidthCqw: doubleWidthCqw } = getSpreadMetrics({
                      baseHeightCqw: 6.5,
                      maxSpreadWidthCqw: 19,
                      pagesInSpread: 2
                    });

                    return (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: 10, x: '-50%' }}
                        animate={{ opacity: 1, scale: 1, y: 0, x: '-50%' }}
                        exit={{ opacity: 0, scale: 0.9, y: 10, x: '-50%' }}
                        transition={{ duration: 0.2 }}
                        className="absolute bottom-[calc(100%+1.8cqw)] left-1/2 w-max rounded-[1.2cqw] p-[0.55cqw] pb-[0.4cqw] z-[100] pointer-events-none border-[1.5px]"
                        style={{
                          backgroundColor: getLayoutColor('dropdown-bg', '#555555'),
                          borderColor: getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.4)
                        }}
                      >
                        <div
                          className="flex rounded-[0.75cqw] mb-[0.4cqw] overflow-hidden border border-gray-100 items-center justify-center p-[0.25cqw]"
                          style={{ backgroundColor: 'rgba(255, 255, 255, 0.1)' }}
                        >
                          <div
                            className="flex items-center justify-center"
                            style={{ width: `${doubleWidthCqw}cqw`, height: `${heightCqw}cqw` }}
                          >
                            <div
                              className="flex overflow-hidden rounded-[0.35cqw] bg-white"
                              style={{ width: `${totalWidthCqw}cqw`, height: `${heightCqw}cqw` }}
                            >
                              {spread.pages.map((p, pIdx) => (
                                <div
                                  key={pIdx}
                                  className={`flex-1 ${spread.pages.length > 1 ? 'max-w-[50%] border-r border-gray-200/80 last:border-r-0' : 'max-w-full'} h-full bg-white overflow-hidden relative`}
                                >
                                  <PageThumbnail
                                    html={p?.html || p?.content || ''}
                                    index={spread.indices[pIdx]}
                                    scale={scale}
                                    baseWidth={pageWidth}
                                    baseHeight={pageHeight}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div
                          className="text-center text-[1.1cqw] font-medium pb-[0.15cqw] whitespace-nowrap"
                          style={{ color: getLayoutColor('dropdown-text', '#FFFFFF') }}
                        >
                          {spread.label}
                        </div>
                        {/* Tooltip Arrow */}
                        <div className="absolute top-[calc(100%-2px)] left-1/2 -translate-x-1/2 w-[3cqw] h-[1.5cqw] flex items-start justify-center">
                          <svg
                            viewBox="0 0 60 20"
                            className="w-full h-full"
                            style={{
                              fill: getLayoutColor('dropdown-bg', '#555555'),
                              stroke: getLayoutColorAlpha('dropdown-text', '255, 255, 255', 0.4),
                              strokeWidth: 3
                            }}
                            preserveAspectRatio="none"
                          >
                            <path d="M0,0 C15,0 25,2 30,20 C35,2 45,0 60,0 Z" />
                          </svg>
                        </div>
                      </motion.div>
                    );
                  })()}
                </AnimatePresence>
              </div>
            );
          })}
        </div>

        {/* Right Zoom Controls */}
        {(settings?.viewing?.zoom ?? true) && (
          <div className="flex items-center gap-[1cqw]">
            <div className="flex items-center gap-[1.2cqw] px-[1.2cqw] py-[0.5cqw] rounded-[0.5cqw]" style={{ backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.1) }}>
              <button onClick={zoomOut} className="transition-colors hover:opacity-80" style={{ color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.8) }}>
                <Icon icon="ph:magnifying-glass-minus-bold" className="w-[1.2cqw] h-[1.2cqw]" />
              </button>
              <span className="text-[1.1cqw] font-bold" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF') }}>
                {Math.round((activeZoom || 1) * 100)}%
              </span>
              <button onClick={zoomIn} className="transition-colors hover:opacity-80" style={{ color: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.8) }}>
                <Icon icon="ph:magnifying-glass-plus-bold" className="w-[1.2cqw] h-[1.2cqw]" />
              </button>
            </div>
            <button onClick={resetZoom} className="transition-colors hover:opacity-80 px-[1.5cqw] py-[0.5cqw] rounded-[0.5cqw] text-[1.1cqw] font-bold" style={{ color: getLayoutColor('toolbar-text-main', '#FFFFFF'), backgroundColor: getLayoutColorAlpha('toolbar-text-main', '255, 255, 255', 0.2) }}>
              Reset
            </button>
          </div>
        )}

      </div>

      <AnimatePresence>
        {activePopup === 'thumbnails' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-x-0 top-[7.5%] bottom-[6%] z-[5000] flex items-center justify-end bg-transparent"
            data-radial-wheel="true"
            onClick={() => setActivePopup(null)}
            onWheel={handleRadialWheel}
          >
            <svg className="absolute w-0 h-0 invisible">
              <defs>
                <filter id="clean-shadow-tablet" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur in="SourceAlpha" stdDeviation="4" />
                  <feOffset dx="0" dy="4" />
                  <feComponentTransfer><feFuncA type="linear" slope="0.25" /></feComponentTransfer>
                  <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
              </defs>
            </svg>

            <div
              className="relative w-[52cqw] h-[52cqw] flex items-center justify-center pointer-events-auto"
              style={{ transform: 'translateX(40%) translateY(0%)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="absolute inset-0 flex items-center justify-center">
                {(() => {
                  const opacity = ringTheme.fillOpacity ?? 0.2;
                  const ringFill = ringTheme.colorId
                    ? getLayoutColorAlpha(ringTheme.colorId, ringTheme.defaultRgb, opacity)
                    : `rgba(${ringTheme.defaultRgb}, ${opacity})`;
                  return (
                    <svg viewBox="0 0 888 888" className="w-full h-full pointer-events-none" style={{ position: 'absolute' }}>
                      <path
                        d="M444 0C689.214 0 888 198.786 888 444C888 689.214 689.214 888 444 888C198.786 888 0 689.214 0 444C0 198.786 198.786 0 444 0ZM444 184C300.4 184 184 300.4 184 444C184 587.6 300.4 704 444 704C587.6 704 704 587.6 704 444C704 300.4 587.6 184 444 184Z"
                        fill={ringFill}
                        filter="url(#clean-shadow-tablet)"
                      />
                    </svg>
                  );
                })()}
              </div>

              {(() => {
                const baseAngle = 180;
                const orbitRadius = 39.6;
                const total = displaySpreads.length;
                const safeActiveSpreadIdx = Math.max(0, activeSpreadIdx);
                const isDotPreviewActive = hoveredDotIdx !== null && hoveredDotIdx < total;
                const baseFocusIndex = safeActiveSpreadIdx + radialScroll;
                let rawFocusIndex = baseFocusIndex;
                if (isDotPreviewActive) {
                  if (useWindowedDial && total > 0) {
                    const baseMod = ((Math.round(baseFocusIndex) % total) + total) % total;
                    let delta = hoveredDotIdx - baseMod;
                    if (delta > total / 2) delta -= total;
                    if (delta < -total / 2) delta += total;
                    rawFocusIndex = Math.round(baseFocusIndex) + delta;
                  } else {
                    rawFocusIndex = hoveredDotIdx;
                  }
                }
                const focusIndex = useWindowedDial
                  ? rawFocusIndex
                  : Math.max(0, Math.min(Math.max(0, total - 1), rawFocusIndex));
                const parentRotation = -focusIndex * angleStep;

                return (
                  <motion.div
                    className="absolute inset-0 z-10 pointer-events-none"
                    animate={{ rotate: parentRotation }}
                    transition={{ type: "spring", stiffness: 120, damping: 20, mass: 0.8 }}
                  >
                    {(useWindowedDial
                      ? Array.from({ length: 13 }, (_, idx) => Math.round(focusIndex) + (idx - 6))
                      : displaySpreads.map((_, i) => i)
                    ).map((slotIndex) => {
                      if (total === 0) return null;

                      const rawFocusedIdx = Math.round(focusIndex);
                      let virtualIndex = slotIndex;
                      let spreadIdx = slotIndex;
                      let isVisuallyVisible = true;
                      let isActive = false;

                      let isDotHovered = false;
                      if (useWindowedDial) {
                        spreadIdx = ((virtualIndex % total) + total) % total;
                        const distance = Math.abs(virtualIndex - focusIndex);
                        isVisuallyVisible = distance <= 6;
                        isDotHovered = isDotPreviewActive && spreadIdx === hoveredDotIdx;
                        isActive = isDotPreviewActive
                          ? isDotHovered
                          : (hoveredIdx !== null ? (hoveredIdx === spreadIdx) : (virtualIndex === rawFocusedIdx));
                      } else {
                        const clampedFocusedIdx = Math.max(0, Math.min(total - 1, rawFocusedIdx));
                        isDotHovered = isDotPreviewActive && slotIndex === hoveredDotIdx;
                        isActive = isDotPreviewActive
                          ? isDotHovered
                          : (hoveredIdx !== null ? (hoveredIdx === slotIndex) : (clampedFocusedIdx === slotIndex));
                        const distance = Math.abs(virtualIndex - focusIndex);
                        isVisuallyVisible = distance <= 6;
                      }

                      const spread = displaySpreads[spreadIdx];
                      if (!spread) return null;

                      const fixedAngleDeg = baseAngle + virtualIndex * angleStep;
                      const fixedAngleRad = fixedAngleDeg * (Math.PI / 180);
                      const x = 50 + orbitRadius * Math.cos(fixedAngleRad);
                      const y = 50 + orbitRadius * Math.sin(fixedAngleRad);

                      return (
                        <motion.div
                          key={useWindowedDial ? virtualIndex : slotIndex}
                          className={`absolute cursor-pointer flex items-center justify-center p-0 transition-opacity duration-300 ${isVisuallyVisible ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'}`}
                          style={{
                            left: `${x}%`,
                            top: `${y}%`,
                            width: '10.5cqw',
                            height: '8.25cqw',
                            marginLeft: '-5.25cqw',
                            marginTop: '-4.125cqw',
                            zIndex: isActive ? 50 : 10,
                          }}
                          animate={{ rotate: fixedAngleDeg + 90, scale: isDotHovered ? 1.08 : (isActive ? 1.05 : 1) }}
                          transition={{ duration: 0 }}
                          onMouseEnter={() => setHoveredIdx(useWindowedDial ? spreadIdx : slotIndex)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          onClick={() => {
                            if (onPageClick) onPageClick(spread.indices[0]);
                            if (bookRef?.current?.pageFlip) {
                              bookRef.current.pageFlip().turnToPage(spread.indices[0]);
                            }
                          }}
                        >
                          <svg viewBox="0 0 170 173" className="w-full h-full overflow-visible">
                            <g transform="rotate(90, 85, 86.5)">
                              <path
                                d="M9.29472 11.4862C11.1722 3.10828 19.7989 -1.79399 28.0408 0.611489L161.222 39.4818C168.942 41.7352 173.506 49.6146 172.035 57.5216C167.9 79.7315 167.621 96.4086 170.486 118.929C171.485 126.787 166.576 134.264 158.88 136.14L24.4315 168.911C16.05 170.953 7.62316 165.607 6.15266 157.106C-2.91853 104.667 -2.03183 62.0294 9.29472 11.4862Z"
                                fill={getLayoutColor('dropdown-bg', '#3E4491')}
                                stroke={isDotHovered ? getLayoutColor('dropdown-text', '#FFFFFF') : 'none'}
                                strokeWidth={isDotHovered ? 5 : 0}
                                className="transition-colors duration-300"
                              />
                            </g>
                            <text
                              x="50%"
                              y="50%"
                              fill={getLayoutColor('dropdown-text', '#FFFFFF')}
                              fontSize="20"
                              fontWeight="bolder"
                              textAnchor="middle"
                              alignmentBaseline="middle"
                              style={{ letterSpacing: '0.04em' }}
                              className={`select-none ${isDotHovered ? 'opacity-100' : 'opacity-90'}`}
                              transform="rotate(90, 85, 86.5)"
                            >
                              {spread.label}
                            </text>
                          </svg>
                        </motion.div>
                      );
                    })}
                  </motion.div>
                );
              })()}

              <motion.div className="absolute w-[31cqw] h-[31cqw] z-[100] flex items-center justify-center pointer-events-none">
                <div className="relative w-full h-full flex items-center justify-center">
                  <div className="absolute z-[150] flex items-center" style={{ transform: 'translateX(-3.75cqw)' }}>
                    <div className="w-[1cqw] h-[1cqw] bg-white rotate-45 -mr-[0.5cqw] rounded-[0.1cqw]" />
                    {(() => {
                      if (!displaySpreads || displaySpreads.length === 0) return null;
                      const safeActiveSpreadIdx = Math.max(0, activeSpreadIdx);
                      const rawFocusIdx = Math.round(safeActiveSpreadIdx + radialScroll);
                      const mappedFocusIdx = useWindowedDial
                        ? ((rawFocusIdx % displaySpreads.length) + displaySpreads.length) % displaySpreads.length
                        : Math.max(0, Math.min(displaySpreads.length - 1, rawFocusIdx));
                      const isDotPreviewActive = hoveredDotIdx !== null && hoveredDotIdx < spreads.length;
                      const hubSpreadIdx = isDotPreviewActive
                        ? hoveredDotIdx
                        : (hoveredIdx !== null ? (hoveredIdx % spreads.length) : mappedFocusIdx);
                      const hubSpread = spreads[hubSpreadIdx] || spreads[0];
                      if (!hubSpread || !hubSpread.pages) return null;
                      const { heightCqw, totalWidthCqw, scale } = getSpreadMetrics({
                        baseHeightCqw: 8.0,
                        maxSpreadWidthCqw: 14.5,
                        pagesInSpread: hubSpread.pages.length,
                        capByPagesInSpread: true
                      });
                      return (
                        <div
                          className="bg-white rounded-[0.5cqw] p-[0.4cqw] flex items-center justify-center border border-gray-100/80 shadow-lg"
                          style={{ width: `${totalWidthCqw + 0.8}cqw`, height: `${heightCqw + 0.8}cqw` }}
                        >
                          <div className="flex w-full h-full gap-0 items-center justify-center bg-white rounded-[0.3cqw] overflow-hidden">
                            {hubSpread.pages.map((p, pIdx) => (
                              <div key={pIdx} className={`flex-1 ${hubSpread.pages.length > 1 ? 'max-w-[50%] border-r border-gray-200/80 last:border-r-0' : 'max-w-full'} h-full bg-white overflow-hidden relative flex items-center justify-center`}>
                                <PageThumbnail html={p?.html || p?.content || ''} index={hubSpread.indices[pIdx]} scale={scale} baseWidth={pageWidth} baseHeight={pageHeight} />
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ShareModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        isTabletLayout={true}
        currentBook={currentBook || settings}
        activeLayout={activeLayout || '2'}
      />
    </div>
  );
};

export default TabletLayout2;
