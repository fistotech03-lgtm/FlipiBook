import React from 'react';
import { motion } from 'framer-motion';
import { getBookmarkSVGPath } from '../../components/BookmarkStylesPopup';

const BookmarkTab = ({ label, color, pageIndex, currentPage, index, onClick, styleIdx = 1, font = 'Poppins', flipTime = 500, singlePage, spacing = 5, hidden = false, isTablet = false, isMobile = false, bookHeight = 566 }) => {
    // Determine leaf and flip state physically bound to the leaf structure
    const leafIndex = Math.floor(pageIndex / 2);
    const isFlipped = !singlePage && currentPage >= 2 * leafIndex + 1;

    // Fixed vertical position ensures the tab stays anchored relative to the page
    const topOffsetVW = index * spacing;
    const displayLabel = label.length > 12 ? label.substring(0, 11) + '...' : label;

    const safeHeight = Number.isFinite(bookHeight) && bookHeight > 0 ? bookHeight : 300;
    const isFixedPxLayout = isTablet || isMobile;
    const tabWidthPx = isMobile
        ? Math.max(11, Math.min(14, Math.round(safeHeight * 0.038)))
        : Math.max(16, Math.round(safeHeight * 0.065));
    const tabHeightPx = isMobile
        ? Math.max(42, Math.round(safeHeight * 0.16))
        : Math.max(36, Math.round(safeHeight * 0.146));
    const tabStepPx = isMobile
        ? Math.max(tabHeightPx + 4, Math.round((spacing / 5) * safeHeight * 0.175))
        : Math.round((spacing / 5) * safeHeight * 0.162);
    const tabFontSizePx = isMobile
        ? Math.max(8.5, Math.min(10, Math.round(safeHeight * 0.028)))
        : Math.max(7, Math.round(safeHeight * 0.022));

    return (
        <div
            className="absolute pointer-events-none"
            style={{
                top: 0,
                left: singlePage || isFlipped ? '0%' : '50%',
                width: singlePage ? '100%' : '50%',
                height: '100%',
                zIndex: isFlipped ? 50 - index : 50 + index,
                // Fades out while its sheet turns (switching side), fades back in on the new side
                opacity: hidden ? 0 : 1,
                visibility: hidden ? 'hidden' : 'visible',
                transition: hidden
                    ? 'none'
                    : 'opacity 180ms ease',
            }}
        >
            <motion.div
                whileHover={{ scale: 1.1, filter: 'brightness(1.1)' }}
                className="absolute flex items-center justify-center cursor-pointer pointer-events-auto origin-center"
                style={{
                    top: isFixedPxLayout ? `calc(10% + ${index * tabStepPx}px)` : `calc(10% + ${topOffsetVW}vw)`,
                    ...(isFlipped
                        ? { left: isFixedPxLayout ? `-${tabWidthPx}px` : '-2vw' }
                        : { right: isFixedPxLayout ? `-${tabWidthPx}px` : '-2vw' }), // Sticking out of the outer edge of the leaf
                    width: isFixedPxLayout ? `${tabWidthPx}px` : '2vw',
                    height: isFixedPxLayout ? `${tabHeightPx}px` : '4.5vw',
                    fontFamily: font,
                }}
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (onClick) onClick(e);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
            >
                <svg
                    viewBox="0 0 40 98"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full drop-shadow-[0_1px_2px_rgba(0,0,0,0.15)]"
                    style={isFlipped ? { transform: 'scaleX(-1)' } : undefined}
                >
                    {color === 'multi-color' && (
                        <defs>
                            <linearGradient id={`grad-${index}`} x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stopColor="#FF0000" />
                                <stop offset="20%" stopColor="#FFFF00" />
                                <stop offset="40%" stopColor="#00FF00" />
                                <stop offset="60%" stopColor="#00FFFF" />
                                <stop offset="80%" stopColor="#0000FF" />
                                <stop offset="100%" stopColor="#FF00FF" />
                            </linearGradient>
                        </defs>
                    )}
                    <path d={getBookmarkSVGPath(styleIdx)} fill={color === 'multi-color' ? `url(#grad-${index})` : (color || '#C45A5A')} />
                </svg>
                <span
                    className="relative z-10 text-white font-semibold whitespace-nowrap leading-none text-center"
                    style={{
                        writingMode: 'vertical-rl',
                        transform: isFlipped ? undefined : 'rotate(180deg)',
                        fontSize: isFixedPxLayout ? `${tabFontSizePx}px` : '0.65vw',
                        letterSpacing: isMobile ? '0.02em' : undefined,
                        textRendering: 'geometricPrecision',
                        WebkitFontSmoothing: 'antialiased',
                        display: 'block'
                    }}
                >
                    {displayLabel}
                </span>
            </motion.div>
        </div>
    );
};


export default BookmarkTab;
