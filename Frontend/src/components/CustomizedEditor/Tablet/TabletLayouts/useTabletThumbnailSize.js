import { useRef, useState, useEffect, useCallback } from 'react';

/**
 * Computes aspect-ratio-accurate thumbnail dimensions and transform scales
 * in container-width (`cqw`) units for Tablet layouts.
 */
export const useTabletThumbnailSize = (children) => {
    const containerRef = useRef(null);
    const [containerWidth, setContainerWidth] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth * 0.55 : 780
    );

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        const updateWidth = () => {
            if (el.clientWidth > 0) {
                setContainerWidth(el.clientWidth);
            }
        };

        updateWidth();

        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(updateWidth);
            observer.observe(el);
            return () => observer.disconnect();
        }

        window.addEventListener('resize', updateWidth);
        return () => window.removeEventListener('resize', updateWidth);
    }, []);

    const pageWidth = children?.props?.WIDTH || 400;
    const pageHeight = children?.props?.HEIGHT || 566;
    const pageRatio = pageWidth / pageHeight;
    const isLandscapeBook = pageWidth > pageHeight;
    const cqwToPx = containerWidth / 100;

    const getSpreadMetrics = useCallback(
        ({ baseHeightCqw, maxSpreadWidthCqw, pagesInSpread = 2, capByPagesInSpread = false }) => {
            const capPages = capByPagesInSpread ? pagesInSpread : 2;
            const heightCqw = maxSpreadWidthCqw
                ? Math.min(baseHeightCqw, maxSpreadWidthCqw / (pageRatio * capPages))
                : baseHeightCqw;
            const singleWidthCqw = heightCqw * pageRatio;
            const totalWidthCqw = singleWidthCqw * pagesInSpread;
            const scale = (heightCqw * cqwToPx) / pageHeight;

            return {
                heightCqw,
                singleWidthCqw,
                totalWidthCqw,
                scale,
            };
        },
        [pageRatio, cqwToPx, pageHeight]
    );

    return {
        containerRef,
        pageWidth,
        pageHeight,
        pageRatio,
        isLandscapeBook,
        getSpreadMetrics,
    };
};

/**
 * Returns true when the current flipbook originates from a PDF upload.
 */
export const isPdfBook = ({ currentBook, settings, pages } = {}) => {
    const bookType = String(currentBook?.bookType || currentBook?.meta?.bookType || '').toLowerCase();
    if (bookType === 'pdf' || currentBook?.isPdfProject || settings?.isPdfProject) {
        return true;
    }
    return Array.isArray(pages) && pages.some(
        (p) =>
            p?.html &&
            (p.html.includes('data-name="PDF Background"') ||
                p.html.includes('data-type="pdf-vector-layer"') ||
                p.html.includes('Document Shield'))
    );
};

export default useTabletThumbnailSize;
