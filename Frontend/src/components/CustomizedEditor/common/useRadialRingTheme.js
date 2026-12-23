import { useEffect, useState } from 'react';
import { resolveRadialRingTheme } from '../utils/colorHelpers';

const isCssVar = (val) => typeof val === 'string' && val.trim().startsWith('var(');

/**
 * Tracks live `--dropdown-bg`, `--dropdown-text`, and `--toolbar-bg` CSS variables
 * on the layout container so the radial thumbnail ring immediately switches to a
 * contrasting color when popup colors are flipped.
 */
export const useRadialRingTheme = (rootRef, explicitColors = {}) => {
    const { dropdownBg: expBg, dropdownText: expText, toolbarBg: expToolbar } = explicitColors;
    const [ringTheme, setRingTheme] = useState(() => resolveRadialRingTheme());

    useEffect(() => {
        const update = () => {
            const el = rootRef?.current;
            const styles = el ? getComputedStyle(el) : null;
            const readVar = (name, explicitVal) => {
                if (explicitVal && !isCssVar(explicitVal)) return explicitVal;
                if (!styles) return '';
                return (
                    styles.getPropertyValue(`--${name}`).trim() ||
                    styles.getPropertyValue(`--${name}-rgb`).trim()
                );
            };

            const next = resolveRadialRingTheme({
                dropdownBg: readVar('dropdown-bg', expBg),
                dropdownText: readVar('dropdown-text', expText),
                toolbarBg: readVar('toolbar-bg', expToolbar),
            });

            setRingTheme((prev) =>
                prev.isFlipped === next.isFlipped &&
                prev.colorId === next.colorId &&
                prev.defaultColor === next.defaultColor &&
                prev.fillOpacity === next.fillOpacity
                    ? prev
                    : next
            );
        };

        update();

        const el = rootRef?.current;
        if (!el || typeof MutationObserver === 'undefined') return undefined;

        const target = el.closest('[style*="--dropdown-bg"]') || document.getElementById('preview-area-root') || el;
        const observer = new MutationObserver(update);
        observer.observe(target, { attributes: true, attributeFilter: ['style'] });
        return () => observer.disconnect();
    }, [rootRef, expBg, expText, expToolbar]);

    return ringTheme;
};

export default useRadialRingTheme;
