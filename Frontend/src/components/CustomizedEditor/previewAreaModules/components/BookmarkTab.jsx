import React from 'react';
import { motion } from 'framer-motion';
import { getBookmarkSVGPath } from '../../components/BookmarkStylesPopup';

const BookmarkTab = ({ label, color, pageIndex, currentPage, index, onClick, styleIdx = 1, font = 'Poppins', flipTime = 500, singlePage, spacing = 5, hidden = false, isTablet = false, bookHeight = 566 }) => {
    // Determine leaf and flip state physically bound to the leaf structure
    const leafIndex = Math.floor(pageIndex / 2);
    const isFlipped = !singlePage && currentPage >= 2 * leafIndex + 1;

    // Fixed vertical position ensures the tab stays anchored relative to the page
    const topOffsetVW = index * spacing;
    const displayLabel = label.length > 12 ? label.substring(0, 11) + '...' : label;

    const safeHeight = Number.isFinite(bookHeight) && bookHeight > 0 ? bookHeight : 300;
    const tabWidthPx = Math.max(16, Math.round(safeHeight * 0.065));
    const tabHeightPx = Math.max(36, Math.round(safeHeight * 0.146));
    const tabStepPx = Math.round((spacing / 5) * safeHeight * 0.162);
    const tabFontSizePx = Math.max(7, Math.round(safeHeight * 0.022));

    return (
        <div
            className="absolute pointer-events-none"
            style={{
                top: 0,
                left: singlePage ? '0%' : '50%',
                width: singlePage ? '100%' : '50%',
                height: '100%',
                transformOrigin: 'left center',
                transform: `rotateY(${isFlipped ? -180 : 0}deg)`,
                zIndex: isFlipped ? 50 - index : 50 + index,
                // Fades out while its sheet turns (switching side), fades back in on the new side
                opacity: hidden ? 0 : 1,
                visibility: hidden ? 'hidden' : 'visible',
                transition: hidden
                    ? 'opacity 160ms ease, visibility 0s linear 160ms'
                    : 'opacity 320ms ease 80ms',
            }}
        >
            <motion.div
                whileHover={{ scale: 1.1, filter: 'brightness(1.1)' }}
                className="absolute flex items-center justify-center cursor-pointer pointer-events-auto origin-center"
                style={{
                    top: isTablet ? `calc(10% + ${index * tabStepPx}px)` : `calc(10% + ${topOffsetVW}vw)`,
                    right: isTablet ? `-${tabWidthPx}px` : '-2vw', // Sticking out of the right edge of the leaf
                    width: isTablet ? `${tabWidthPx}px` : '2vw',
                    height: isTablet ? `${tabHeightPx}px` : '4.5vw',
                    fontFamily: font,
                    backfaceVisibility: 'visible',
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
                    className="relative z-10 text-white font-semibold whitespace-nowrap leading-tight drop-shadow-sm text-center"
                    style={{
                        transform: `rotate(-90deg) scaleX(${isFlipped ? -1 : 1})`,
                        fontSize: isTablet ? `${tabFontSizePx}px` : '0.65vw',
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
