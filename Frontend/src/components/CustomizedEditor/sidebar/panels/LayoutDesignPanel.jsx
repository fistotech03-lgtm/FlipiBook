import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import { ChevronsLeft } from 'lucide-react';
import LayoutColorCustomizer from '../../LayoutColorCustomizer';
import ColorPicker from '@shared/color';
import { LAYOUT_DEFAULT_COLORS } from '../../utils/layoutColors';
import { useEntitlements } from '../../../../store/hooks';
import { getFeaturePlanAccess } from '../../../../utils/featureEntitlements';

import layout1 from '../../../../assets/layout/Layout1.webp';
import layout2 from '../../../../assets/layout/Layout2.webp';
import layout3 from '../../../../assets/layout/Layout3.webp';
import layout4 from '../../../../assets/layout/Layout4.webp';
import layout5 from '../../../../assets/layout/Layout5.webp';
import layout6 from '../../../../assets/layout/Layout6.webp';
import layout7 from '../../../../assets/layout/Layout7.webp';
import layout8 from '../../../../assets/layout/Layout8.webp';
import { HexColorInput } from '@shared/ui';

const layoutImages = [layout1, layout2, layout3, layout4, layout5, layout6, layout7, layout8];

export { LAYOUT_DEFAULT_COLORS };



// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
const Layout = ({ onBack, activeLayout, onUpdateLayout, layoutColors, onUpdateLayoutColors, onTocSettingsClick }) => {
    const entitlements = useEntitlements();
    const featureAccess = getFeaturePlanAccess(entitlements);
    const maxLayouts = featureAccess.maxLayouts;
    const isThemeColorsLocked = featureAccess.themesAndAnimationMode === 'default';
    const [colorPopup, setColorPopup] = useState(null);
    const [activeTab, setActiveTab] = useState('Layouts');
    const [inlinePickerOpen, setInlinePickerOpen] = useState(null); // { colorId: string }
    const [inlineHexDrafts, setInlineHexDrafts] = useState({});

    // ── Helper to format layout colors payload matching backend schema ────
    const formatLayoutColorsPayload = (updated) => {
        if (!updated) return updated;
        const layout1 = updated[1] || updated['1'] || [];
        const primaryToolbarHex = (Array.isArray(layout1) ? layout1.find(c => c && c.id === 'toolbar-bg')?.hex : null) || updated.toolbarColor?.primary || '';
        const secondaryToolbarHex = (Array.isArray(layout1) ? layout1.find(c => c && c.id === 'toolbar-text-main')?.hex : null) || updated.toolbarColor?.secondary || '';
        let primaryPopupHex = (Array.isArray(layout1) ? layout1.find(c => c && ['toc-bg', 'dropdown-bg'].includes(c.id))?.hex : null) || updated.popupColor?.primary || '';
        let secondaryPopupHex = (Array.isArray(layout1) ? layout1.find(c => c && ['toc-text', 'dropdown-text'].includes(c.id))?.hex : null) || updated.popupColor?.secondary || '';

        const checkIsLight = (hex) => {
            if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return false;
            let c = hex.substring(1).toUpperCase();
            if (c.length === 3) c = c.split('').map(x => x + x).join('');
            if (c.length !== 6) return false;
            const r = parseInt(c.substring(0, 2), 16); const g = parseInt(c.substring(2, 4), 16); const b = parseInt(c.substring(4, 6), 16);
            return ((0.299 * r + 0.587 * g + 0.114 * b) / 255) > 0.7;
        };

        if (primaryPopupHex && secondaryPopupHex && checkIsLight(primaryPopupHex) && !checkIsLight(secondaryPopupHex)) {
            const temp = primaryPopupHex;
            primaryPopupHex = secondaryPopupHex;
            secondaryPopupHex = temp;
        }

        return {
            ...updated,
            toolbarColor: {
                primary: primaryToolbarHex,
                secondary: secondaryToolbarHex
            },
            popupColor: {
                primary: primaryPopupHex,
                secondary: secondaryPopupHex
            }
        };
    };

    // ── Helper methods for inline edits ─────────────────────────────────────
    const getTint = (hex, weight = 0.8) => {
        let r = parseInt(hex.slice(1, 3), 16); let g = parseInt(hex.slice(3, 5), 16); let b = parseInt(hex.slice(5, 7), 16);
        r = Math.round(r + (255 - r) * weight); g = Math.round(g + (255 - g) * weight); b = Math.round(b + (255 - b) * weight);
        const toHex = x => x.toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
    };

    const getShade = (hex, weight = 0.6) => {
        if (!hex || hex === 'transparent') return hex;
        let c = hex.substring(1).toUpperCase();
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        if (c.length !== 6) return hex;
        let r = parseInt(c.slice(0, 2), 16); let g = parseInt(c.slice(2, 4), 16); let b = parseInt(c.slice(4, 6), 16);
        r = Math.round(r * (1 - weight)); g = Math.round(g * (1 - weight)); b = Math.round(b * (1 - weight));
        const toHex = x => x.toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
    };

    const isLightColor = (hex) => {
        if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return false;
        let c = hex.substring(1).toUpperCase();
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        if (c.length !== 6) return false;
        const r = parseInt(c.substring(0, 2), 16); const g = parseInt(c.substring(2, 4), 16); const b = parseInt(c.substring(4, 6), 16);
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return luminance > 0.7;
    };

    const ensureDarkText = (hex) => {
        if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return hex;
        let c = hex.substring(1).toUpperCase();
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        if (c.length !== 6) return hex;
        const r = parseInt(c.substring(0, 2), 16); const g = parseInt(c.substring(2, 4), 16); const b = parseInt(c.substring(4, 6), 16);
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (luminance > 0.45) return getShade(hex, 0.5);
        return hex;
    };

    const buildMergedColors = (savedSource) => {
        const saved = savedSource || {};
        const merged = {};
        const toolbarP = saved.toolbarColor?.primary;
        const toolbarS = saved.toolbarColor?.secondary;
        const popupP = saved.popupColor?.primary;
        const popupS = saved.popupColor?.secondary;

        for (const key of Object.keys(LAYOUT_DEFAULT_COLORS)) {
            const idx = parseInt(key);
            merged[idx] = LAYOUT_DEFAULT_COLORS[idx].map((c) => {
                const savedItem = saved[idx]?.find(s => s && s.id === c.id);
                let hexVal = c.hex;
                let opacityVal = c.opacity;

                if (savedItem && savedItem.hex) {
                    hexVal = savedItem.hex;
                    opacityVal = savedItem.opacity !== undefined ? savedItem.opacity : c.opacity;
                } else {
                    if (toolbarP && ['toolbar-bg', 'bottom-toolbar-bg', 'page-number-bg'].includes(c.id)) {
                        hexVal = toolbarP;
                    } else if (toolbarP && ['search-bg-v1', 'search-bg-v2', 'reset-bg'].includes(c.id)) {
                        hexVal = getTint(toolbarP, idx === 6 ? 0.2 : 0.75);
                    } else if (toolbarS && ['toolbar-text-main', 'toolbar-icon', 'search-text-v1', 'reset-text', 'page-number-text'].includes(c.id)) {
                        if (c.id === 'search-text-v1') {
                            const isLightBar = isLightColor(toolbarP || c.hex);
                            hexVal = ensureDarkText(isLightBar ? toolbarS : (toolbarP || c.hex));
                            opacityVal = 100;
                        } else {
                            hexVal = toolbarS;
                            const isLightBg = isLightColor(toolbarP || c.hex);
                            const isStandardPurple = toolbarS.toUpperCase() === '#555555';
                            if (isLightBg && isStandardPurple) opacityVal = 100;
                        }
                    } else if (popupP && ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'].includes(c.id)) {
                        hexVal = popupP;
                    } else if (popupS && ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'].includes(c.id)) {
                        hexVal = popupS;
                    }
                }

                return {
                    ...c,
                    ...(savedItem ? savedItem : {}),
                    hex: hexVal,
                    opacity: opacityVal
                };
            });
        }

        // Auto-correct legacy saved colors for Style B layouts (light background / vibrant text)
        const styleBLayouts = [3, 4, 5, 6, 7, 9];
        const popupPrimaryIds = ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'];
        const popupSecondaryIds = ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'];

        const masterPrimary = merged[1]?.find(c => popupPrimaryIds.includes(c.id))?.hex;
        const masterSecondary = merged[1]?.find(c => popupSecondaryIds.includes(c.id))?.hex;

        if (masterPrimary && masterSecondary) {
            styleBLayouts.forEach(layoutIdx => {
                if (merged[layoutIdx]) {
                    const currentPrimary = merged[layoutIdx].find(c => popupPrimaryIds.includes(c.id))?.hex;
                    const currentSecondary = merged[layoutIdx].find(c => popupSecondaryIds.includes(c.id))?.hex;

                    if (currentPrimary === masterPrimary && currentSecondary === masterSecondary) {
                        merged[layoutIdx] = merged[layoutIdx].map(c => {
                            if (popupPrimaryIds.includes(c.id)) return { ...c, hex: masterSecondary };
                            if (popupSecondaryIds.includes(c.id)) return { ...c, hex: masterPrimary };
                            return c;
                        });
                    }
                }
            });
        }

        return {
            ...merged,
            toolbarColor: savedSource?.toolbarColor || {},
            popupColor: savedSource?.popupColor || {}
        };
    };

    // ── Merge saved with defaults ──────────────────────────────────────────
    const [colors, setColors] = useState(() => buildMergedColors(layoutColors));

    useEffect(() => {
        setColors(buildMergedColors(layoutColors));
    }, [layoutColors]);

    // ── Inline color change handlers ───────────────────────────────────────
    const applyInlineColorPairs = (layoutIdx, pairs) => {
        setColors(prev => {
            const updated = { ...prev };

            for (let i = 1; i <= 9; i++) {
                const defaults = LAYOUT_DEFAULT_COLORS[i] || [];
                const current = updated[i] || [];
                updated[i] = defaults.map(d => {
                    const s = current.find(c => c.id === d.id);
                    return s ? { ...s } : { ...d };
                });
            }

            const masterPrimaryId = 'toolbar-bg';
            const masterSecondaryId = 'toolbar-text-main';
            const popupPrimaryIds = ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'];
            const popupSecondaryIds = ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'];

            const toolbarPairPrimary = pairs.find(([id]) => id === masterPrimaryId)?.[1];
            const toolbarPairSecondary = pairs.find(([id]) => id === masterSecondaryId)?.[1];
            const isToolbarAction = Boolean(toolbarPairPrimary || toolbarPairSecondary);

            const popupPairPrimary = pairs.find(([id]) => popupPrimaryIds.includes(id))?.[1];
            const popupPairSecondary = pairs.find(([id]) => popupSecondaryIds.includes(id))?.[1];
            const isPopupAction = Boolean(popupPairPrimary || popupPairSecondary);

            if (isToolbarAction) {
                for (let i = 1; i <= 9; i++) {
                    const primaryHex = toolbarPairPrimary || updated[i].find(c => c.id === masterPrimaryId)?.hex || '#555555';
                    const secondaryHex = toolbarPairSecondary || updated[i].find(c => c.id === masterSecondaryId)?.hex || '#FFFFFF';

                    const primaryIds = ['toolbar-bg', 'bottom-toolbar-bg', 'page-number-bg'];
                    const shadeIds = ['search-bg-v1', 'search-bg-v2', 'reset-bg'];
                    const contrastIds = ['toolbar-text-main', 'toolbar-icon', 'search-text-v1', 'reset-text', 'page-number-text'];

                    updated[i] = updated[i].map(c => {
                        if (primaryIds.includes(c.id)) return { ...c, hex: primaryHex };
                        if (shadeIds.includes(c.id)) return { ...c, hex: getTint(primaryHex, 0.75) };
                        if (contrastIds.includes(c.id)) {
                            let targetHex = secondaryHex;
                            let targetOpacity = c.opacity;

                            if (c.id === 'search-text-v1') {
                                const isLightBar = isLightColor(primaryHex);
                                targetHex = ensureDarkText(isLightBar ? secondaryHex : primaryHex);
                                targetOpacity = 100;
                            } else {
                                const isLightBg = isLightColor(primaryHex);
                                const isStandardPurple = secondaryHex.toUpperCase() === '#555555';
                                if (isLightBg && isStandardPurple) targetOpacity = 100;
                            }
                            return { ...c, hex: targetHex, opacity: targetOpacity };
                        }
                        return c;
                    });
                }
            }

            if (isPopupAction) {
                const styleBLayouts = [3, 4, 5, 6, 7, 9];
                const sourceIsStyleB = styleBLayouts.includes(layoutIdx);

                const currentSourcePrimary = updated[layoutIdx].find(c => popupPrimaryIds.includes(c.id))?.hex || updated.popupColor?.primary || '#555555';
                const currentSourceSecondary = updated[layoutIdx].find(c => popupSecondaryIds.includes(c.id))?.hex || updated.popupColor?.secondary || '#FFFFFF';

                const sourcePrimaryHex = popupPairPrimary || currentSourcePrimary;
                const sourceSecondaryHex = popupPairSecondary || currentSourceSecondary;

                for (let i = 1; i <= 9; i++) {
                    const targetIsStyleB = styleBLayouts.includes(i);
                    let targetPrimaryHex = sourcePrimaryHex;
                    let targetSecondaryHex = sourceSecondaryHex;

                    if (sourceIsStyleB !== targetIsStyleB) {
                        targetPrimaryHex = sourceSecondaryHex;
                        targetSecondaryHex = sourcePrimaryHex;
                    }

                    updated[i] = updated[i].map(c => {
                        if (popupPrimaryIds.includes(c.id)) return { ...c, hex: targetPrimaryHex };
                        if (popupSecondaryIds.includes(c.id)) return { ...c, hex: targetSecondaryHex };
                        return c;
                    });
                }
            }

            if (!isToolbarAction && !isPopupAction) {
                pairs.forEach(([colorId, newHex]) => {
                    updated[layoutIdx] = updated[layoutIdx].map(c => c.id === colorId ? { ...c, hex: newHex } : c);
                });
            }

            const formatted = formatLayoutColorsPayload(updated);
            if (onUpdateLayoutColors) {
                setTimeout(() => onUpdateLayoutColors(formatted), 0);
            }
            return formatted;
        });
    };

    const handleInlineColorChange = (layoutIdx, colorId, newHex) => {
        applyInlineColorPairs(layoutIdx, [[colorId, newHex]]);
    };

    const handleInlineOpacityChange = (layoutIdx, colorId, newOpacity) => {
        setColors(prev => {
            const updated = { ...prev };

            for (let i = 1; i <= 9; i++) {
                const defaults = LAYOUT_DEFAULT_COLORS[i] || [];
                const current = updated[i] || [];
                updated[i] = defaults.map(d => {
                    const s = current.find(c => c.id === d.id);
                    return s ? { ...s } : { ...d };
                });
            }

            const isToolbarPrimary = colorId === 'toolbar-bg';
            const isToolbarSecondary = colorId === 'toolbar-text-main';
            const isPopupPrimary = ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'].includes(colorId);
            const isPopupSecondary = ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'].includes(colorId);

            if (isToolbarPrimary || isToolbarSecondary || isPopupPrimary || isPopupSecondary) {
                for (let i = 1; i <= 9; i++) {
                    if (isToolbarPrimary) {
                        const idsToSync = ['toolbar-bg', 'bottom-toolbar-bg', 'search-bg-v1', 'search-bg-v2', 'page-number-bg', 'reset-bg'];
                        updated[i] = updated[i].map(c => idsToSync.includes(c.id) ? { ...c, opacity: newOpacity } : c);
                    } else if (isToolbarSecondary) {
                        const idsToSync = ['toolbar-text-main', 'toolbar-icon', 'search-text-v1', 'reset-text', 'page-number-text'];
                        updated[i] = updated[i].map(c => idsToSync.includes(c.id) ? { ...c, opacity: newOpacity } : c);
                    } else if (isPopupPrimary) {
                        const idsToSync = ['toc-bg', 'dropdown-bg', 'thumbnail-outer-v2', 'thumbnail-inner-v2', 'toc-overlay'];
                        updated[i] = updated[i].map(c => idsToSync.includes(c.id) ? { ...c, opacity: newOpacity } : c);
                    } else if (isPopupSecondary) {
                        const idsToSync = ['toc-text', 'dropdown-text', 'dropdown-icon', 'toc-icon'];
                        updated[i] = updated[i].map(c => idsToSync.includes(c.id) ? { ...c, opacity: newOpacity } : c);
                    }
                }
            } else {
                updated[layoutIdx] = updated[layoutIdx].map(c => c.id === colorId ? { ...c, opacity: newOpacity } : c);
            }

            const formatted = formatLayoutColorsPayload(updated);
            if (onUpdateLayoutColors) {
                setTimeout(() => onUpdateLayoutColors(formatted), 0);
            }
            return formatted;
        });
    };

    // ── Handlers ──────────────────────────────────────────────────────────
    const handleLayoutClick = (index) => {
        if (onUpdateLayout) {
            onUpdateLayout(index);
        }
    };

    const layoutNames = { 1: 'Layout 1', 2: 'Layout 2', 3: 'Layout 3', 4: 'Layout 4', 5: 'Layout 5', 6: 'Layout 6', 7: 'Layout 7', 8: 'Layout 8' };

    // ─────────────────────────────────────────────────────────────────────
    return (
        <div className="flex flex-col h-full bg-transparent font-sans relative">
            <style>{`
                .hide-scrollbar::-webkit-scrollbar {
                    display: none;
                }
            `}</style>

            {/* Panel Header */}
            <div className="h-[7.5vh] flex items-center justify-between px-[1.2vw] border-b border-gray-100 flex-shrink-0">
                <div className="flex items-center gap-[0.75vw] text-gray-800">
                    <Icon icon="lucide:layout-panel-left" className="w-[1.4vw] h-[1.4vw] text-black" />
                    <h2 className="text-[1vw] font-semibold text-gray-900">Layout Design</h2>
                </div>
                {onBack && (
                    <button 
                        onClick={onBack} 
                        className="w-[2vw] h-[2vw] rounded-full flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-all active:scale-90"
                    >
                        <ChevronsLeft className="w-[1.2vw] h-[1.2vw]" strokeWidth={2.2} />
                    </button>
                )}
            </div>

            <div className="flex-1 overflow-y-auto bg-transparent pb-[2.5vw] hide-scrollbar" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                <div className="relative flex flex-col w-full min-h-full pb-[5vw]">
                    {/* ── Top Tab Buttons ── */}
                    <div className="sticky top-0 z-[50] py-[0.7vw] mb-[0.8vw] bg-[#fafafa] px-[1vw] border-b border-gray-200">
                      <div className="flex bg-gray-100/80 p-[0.25vw] rounded-[0.6vw] gap-[0.25vw] border border-gray-200/50">
                        {['Layouts', 'Layout Colors'].map((tab) => {
                          const isActive = activeTab === tab;
                          return (
                            <button
                              key={tab}
                              onClick={() => {
                                setActiveTab(tab);
                                if (tab === 'Layouts') {
                                  setColorPopup(null);
                                } else if (tab === 'Layout Colors' && onTocSettingsClick) {
                                  onTocSettingsClick();
                                }
                              }}
                              className={`flex-1 py-[0.7vh] rounded-[0.45vw] text-[0.75vw] font-semibold transition-all cursor-pointer ${isActive
                                ? 'bg-white text-[#EC5137] shadow-sm border border-gray-200/60'
                                : 'text-gray-500 hover:text-gray-800'
                                }`}
                            >
                              {tab}
                            </button>
                          );
                        })}
                      </div>
                    </div>



            {/* ── Layout Grid ── */}
            {activeTab === 'Layouts' && (
                <div className="px-[1vw] pb-[1vw] grid grid-cols-2 gap-[0.8vw] relative z-[10]">
                    {layoutImages.map((img, index) => {
                        const layoutIds = [1, 2, 3, 4, 5, 6, 7, 8];
                        const layoutNum = layoutIds[index];
                        const isActive = activeLayout === layoutNum;
                        const layoutName = layoutNames[layoutNum] || `Layout ${layoutNum}`;
                        const isSpotlighted = isActive && colorPopup;
                        const isLocked = maxLayouts > 0 && index >= maxLayouts;
                        const requiredPlan = index >= 5 ? 'Diamond' : index >= 3 ? 'Gold' : 'Silver';

                        return (
                            <div
                                key={index}
                                onClick={() => {
                                    if (isLocked) {
                                        window.dispatchEvent(
                                            new CustomEvent('entitlement-upgrade-prompt', {
                                                detail: {
                                                    featureLabel: 'Layout Design',
                                                    requiredPlan,
                                                    message: `${layoutName} is included on the ${requiredPlan} plan and above (current plan: ${entitlements?.planName || 'Free'}).`,
                                                },
                                            })
                                        );
                                        return;
                                    }
                                    if (!colorPopup) handleLayoutClick(layoutNum);
                                }}
                                className={`flex flex-col items-center gap-[0.4vw] cursor-pointer group ${isLocked ? 'opacity-70' : ''}`}
                            >
                                <div
                                    className={`w-full p-[0.35vw] rounded-[0.8vw] transition-all duration-300 border-2 relative ${isActive
                                        ? 'border-[#E05638] bg-white shadow-[0_4px_12px_rgba(224,86,56,0.12)] scale-[1.02]'
                                        : 'border-transparent hover:bg-gray-50'
                                        } ${isSpotlighted ? 'relative z-[310] !bg-white' : ''}`}
                                >
                                    {isLocked && (
                                        <Icon
                                            icon="solar:crown-bold"
                                            className="absolute top-[0.6vw] right-[0.6vw] z-20 w-[0.95vw] h-[0.95vw] min-w-[14px] min-h-[14px] text-[#F59E0B] drop-shadow-sm pointer-events-none"
                                        />
                                    )}
                                    <div className="relative rounded-[0.6vw] overflow-hidden transition-all bg-[#F8F9FA] aspect-[1.4/1]">
                                        <img src={img} alt={layoutName} className="w-full h-full object-cover" />
                                    </div>
                                </div>

                                <div className="flex items-center justify-center pt-[0.1vw]">
                                    <span className={`font-semibold transition-colors ${isActive ? 'text-[#E05638] text-[0.8vw]' : 'text-gray-700 text-[0.75vw] group-hover:text-gray-900'}`}>
                                        {layoutName}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ── Inline Layout Colors View ── */}
            {activeTab === 'Layout Colors' && (() => {
                const currentLayoutColors = (LAYOUT_DEFAULT_COLORS[activeLayout] || []).map(d => {
                    const saved = (colors[activeLayout] || []).find(s => s.id === d.id);
                    return saved ? { ...saved } : { ...d };
                });

                const styleBLayouts = [3, 4, 5, 6, 7, 9];
                const isStyleB = styleBLayouts.includes(activeLayout);
                
                const fallbackPopupPrimary = isStyleB ? (colors.popupColor?.secondary || '#FFFFFF') : (colors.popupColor?.primary || '#555555');
                const fallbackPopupSecondary = isStyleB ? (colors.popupColor?.primary || '#555555') : (colors.popupColor?.secondary || '#FFFFFF');

                const toolbarPrimary = currentLayoutColors.find(c => c.id === 'toolbar-bg') || { id: 'toolbar-bg', hex: colors.toolbarColor?.primary || '#555555', opacity: 100 };
                const toolbarSecondary = currentLayoutColors.find(c => c.id === 'toolbar-text-main') || { id: 'toolbar-text-main', hex: colors.toolbarColor?.secondary || '#FFFFFF', opacity: 100 };
                const popupPrimary = currentLayoutColors.find(c => c.id === 'toc-bg') || currentLayoutColors.find(c => c.id === 'dropdown-bg') || { id: 'toc-bg', hex: fallbackPopupPrimary, opacity: 80 };
                const popupSecondary = currentLayoutColors.find(c => c.id === 'toc-text') || currentLayoutColors.find(c => c.id === 'dropdown-text') || { id: 'toc-text', hex: fallbackPopupSecondary, opacity: 100 };

                const colorPresets = [
                    { primary: LAYOUT_DEFAULT_COLORS[1][0].hex, secondary: LAYOUT_DEFAULT_COLORS[1][2].hex },
                    { primary: '#901B44', secondary: '#FFFFFF' },
                    { primary: '#90891B', secondary: '#FFFFFF' },
                    { primary: '#1B9031', secondary: '#FFFFFF' },
                    { primary: '#841B90', secondary: '#FFFFFF' },
                    { primary: '#000000', secondary: '#FFFFFF' },
                    { primary: '#7193B0', secondary: '#E2F2FC' },
                    { primary: '#B77BAC', secondary: '#FFEDFC' },
                    { primary: '#B9887A', secondary: '#FFFFFF' },
                    { primary: '#88BC75', secondary: '#E7F3DE' },
                    { primary: '#94A3B8', secondary: '#FFFFFF' },
                    { primary: '#575C9C', secondary: '#FFFFFF' },
                ];

                // Render a single color row with clickable swatch, editable hex input, opacity, and color picker
                const renderColorRow = (label, colorObj, draftKey) => {
                    const colorId = colorObj.id;
                    const defaultItem = (LAYOUT_DEFAULT_COLORS[activeLayout] || []).find(d => d.id === colorId) || colorObj;
                    const refMax = defaultItem.opacity || 100;
                    const isPickerOpen = inlinePickerOpen?.colorId === colorId;

                    return (
                        <div key={colorId} className="flex items-center relative gap-[0.5vw]">
                            <span className="text-[0.85vw] font-semiboldtext-gray-500 w-[3.5vw] flex-shrink-0">{label}</span>
                            {/* Clickable swatch → opens Colors Pallet */}
                            <button
                                data-color-picker-trigger="true"
                                className="w-[2vw] h-[2vw]  flex-shrink-0 rounded-[0.5vw] border border-gray-400 shadow-sm overflow-hidden cursor-pointer"
                                style={{ backgroundColor: colorObj.hex, opacity: colorObj.opacity / 100 }}
                                onClick={(e) => {
                                    if (isPickerOpen) {
                                        setInlinePickerOpen(null);
                                        return;
                                    }
                                    const el = e.currentTarget;
                                    el.scrollIntoView({ behavior: 'auto', block: 'center' });
                                    const rect = el.getBoundingClientRect();
                                    const verticalOffset = label.includes('2') ? 155 : 115;
                                    const maxTop = typeof window !== 'undefined' ? window.innerHeight - 360 : rect.top;
                                    setInlinePickerOpen({
                                        colorId,
                                        top: Math.max(12, Math.min(rect.top - verticalOffset, maxTop)),
                                        left: rect.right + 6
                                    });
                                }}
                            />
                            {/* Hex + opacity field */}
                            <div className="flex-1 flex items-center justify-between px-[0.5vw] py-[0.5vw] border border-gray-300 rounded-[0.5vw] bg-white">
                                <HexColorInput
                                    type="text"
                                    value={inlineHexDrafts[draftKey] !== undefined ? inlineHexDrafts[draftKey] : colorObj.hex.toUpperCase()}
                                    onChange={e => {
                                        const raw = e.target.value;
                                        setInlineHexDrafts(prev => ({ ...prev, [draftKey]: raw }));
                                        let val = raw.trim();
                                        if (!val.startsWith('#')) val = '#' + val;
                                        if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                                            handleInlineColorChange(activeLayout, colorId, val.toUpperCase());
                                        }
                                    }}
                                    onBlur={() => setInlineHexDrafts(prev => { const n = { ...prev }; delete n[draftKey]; return n; })}
                                    className="text-[0.7vw] font-mono text-gray-600 uppercase bg-transparent outline-none w-full"
                                    maxLength={7}
                                    spellCheck={false}
                                />
                                <span className="text-[0.7vw] text-gray-400 flex-shrink-0">{colorObj.opacity}%</span>
                            </div>
                            {/* Colors Pallet popup */}
                            {isPickerOpen && createPortal(
                                <>
                                    <div
                                        className="fixed inset-0 z-[10004]"
                                        onClick={() => setInlinePickerOpen(null)}
                                    />
                                    <div
                                        className="fixed z-[10005] w-[15vw] pointer-events-auto"
                                        style={{
                                            top: `${inlinePickerOpen.top ?? 120}px`,
                                            left: `${inlinePickerOpen.left ?? 240}px`
                                        }}
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <ColorPicker
                                            hidePalette={true}
                                            color={colorObj.hex}
                                            opacity={colorObj.opacity}
                                            referenceMin={0}
                                            referenceMax={refMax}
                                            onChange={newHex => handleInlineColorChange(activeLayout, colorId, newHex)}
                                            onOpacityChange={newOp => handleInlineOpacityChange(activeLayout, colorId, newOp)}
                                            onClose={() => setInlinePickerOpen(null)}
                                        />
                                    </div>
                                </>,
                                document.body
                            )}
                        </div>
                    );
                };

                const renderColorSection = (title, primaryColor, secondaryColor, primaryDraftKey, secondaryDraftKey) => (
                    <div>
                        {/* Section header */}
                        <div className="flex items-center gap-[0.5vw] pt-[0.5vw] mb-[0.8vw]">
                            <span className="text-[0.9vw] font-bold text-gray-800 whitespace-nowrap">{title}</span>
                            <div className="h-[1px] bg-gray-100 flex-1"></div>
                        </div>

                        {/* Preset swatches: 8-col × 2 rows — clicking applies theme */}
                        <div className="grid grid-cols-6 gap-[0.7vw] mb-[0.7vw]">
                            {colorPresets.map((preset, i) => {
                                const isActive = preset.primary.toUpperCase() === primaryColor.hex.toUpperCase() &&
                                    preset.secondary.toUpperCase() === secondaryColor.hex.toUpperCase();
                                return (
                                    <button
                                        key={i}
                                        className={`relative aspect-square rounded-[0.5vw] border shadow-sm transition-all hover:scale-110 overflow-hidden ${isActive
                                            ? 'border-[#3E4491] border-[0.125vw] ring-[0.125vw] ring-indigo-100 scale-110'
                                            : 'border-gray-200 hover:border-gray-300'
                                            }`}
                                        onClick={() => {
                                            applyInlineColorPairs(activeLayout, [
                                                [primaryColor.id, preset.primary],
                                                [secondaryColor.id, preset.secondary]
                                            ]);
                                        }}
                                    >
                                        <div className="absolute inset-0" style={{ backgroundColor: preset.primary }} />
                                        <svg
                                            viewBox="0 0 24 24"
                                            className="absolute bottom-0 right-0 left-4 top-4 w-105% h-105%"
                                            fill="none"
                                            xmlns="http://www.w3.org/2000/svg"
                                        >
                                            <path
                                                d="M5.8807 5.8807L9.59912 2.16228C14.2178 -2.45636 22.1149 0.814742 22.1149 7.34648V14.7833C22.1149 18.8324 18.8324 22.1149 14.7833 22.1149H7.34647C0.814732 22.1149 -2.45637 14.2178 2.16227 9.59912L5.8807 5.8807Z"
                                                fill={preset.secondary}
                                                transform="translate(2, 2)"
                                            />
                                        </svg>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Customize Colors + swap & reset buttons */}
                        <div className="flex items-center justify-between pt-[0.5vw] pb-[0.5vw] gap-[1vw] ">
                            <span className="text-[0.8vw] font-semibold text-gray-800">Customize Colors</span>
                            <div className="flex items-center gap-[0.5vw]">
                                <button
                                    className="p-[0.3vw] rounded-[0.4vw] bg-white border border-gray-200 shadow-sm text-gray-600 hover:bg-gray-50 transition-colors"
                                    title="Reset colors"
                                    onClick={() => {
                                        const defaultPrimary = (LAYOUT_DEFAULT_COLORS[activeLayout] || []).find(d => d.id === primaryColor.id);
                                        const defaultSecondary = (LAYOUT_DEFAULT_COLORS[activeLayout] || []).find(d => d.id === secondaryColor.id);
                                        if (defaultPrimary) {
                                            handleInlineColorChange(activeLayout, primaryColor.id, defaultPrimary.hex);
                                            handleInlineOpacityChange(activeLayout, primaryColor.id, defaultPrimary.opacity || 100);
                                        }
                                        if (defaultSecondary) {
                                            handleInlineColorChange(activeLayout, secondaryColor.id, defaultSecondary.hex);
                                            handleInlineOpacityChange(activeLayout, secondaryColor.id, defaultSecondary.opacity || 100);
                                        }
                                    }}
                                >
                                    <Icon icon="lucide:rotate-ccw" className="w-[0.85vw] h-[0.85vw]" />
                                </button>
                                <button
                                    className="p-[0.3vw] rounded-[0.4vw] bg-white border border-gray-200 shadow-sm text-gray-600 hover:bg-gray-50 transition-colors"
                                    title="Swap colors"
                                    onClick={() => {
                                        const ph = primaryColor.hex;
                                        const sh = secondaryColor.hex;
                                        applyInlineColorPairs(activeLayout, [
                                            [primaryColor.id, sh],
                                            [secondaryColor.id, ph]
                                        ]);
                                    }}
                                >
                                    <Icon icon="mi:switch" className="w-[0.85vw] h-[0.85vw]" />
                                </button>
                            </div>
                        </div>

                        {/* Color rows */}
                        <div className="flex flex-col gap-[0.5vw] mb-[0.5vw]">
                            {renderColorRow('Color 1 :', primaryColor, primaryDraftKey)}
                            {renderColorRow('Color 2 :', secondaryColor, secondaryDraftKey)}
                        </div>

                        {/* Helper text */}
                        <p className="text-[0.66vw] text-gray-400 font-xs leading-tight">
                            Pick your custom colors. Combining light and dark shades helps create a better visual balance.<span className="text-red-400">*</span>
                        </p>
                    </div>
                );

                return (
                    <div
                        className={`flex flex-col px-[1vw] pb-[1.5vw] gap-[1.2vw] overflow-y-auto ${isThemeColorsLocked ? 'opacity-65 cursor-pointer' : ''}`}
                        style={{ scrollbarWidth: 'none' }}
                        onClickCapture={(e) => {
                            if (isThemeColorsLocked) {
                                e.preventDefault();
                                e.stopPropagation();
                                window.dispatchEvent(
                                    new CustomEvent('entitlement-upgrade-prompt', {
                                        detail: {
                                            featureLabel: 'Theme colors and background animation',
                                            requiredPlan: 'Silver',
                                            message: `Custom Theme Colors are included on the Silver plan and above (current plan: ${entitlements?.planName || 'Free'}).`,
                                        },
                                    })
                                );
                            }
                        }}
                    >
                        {isThemeColorsLocked && (
                            <div className="flex items-center justify-between px-[0.7vw] py-[0.45vw] rounded-[0.45vw] bg-amber-50 border border-amber-200 text-amber-800 text-[0.7vw] font-medium">
                                <span>Custom Theme Colors require Silver+</span>
                                <Icon icon="solar:crown-bold" className="w-[0.9vw] h-[0.9vw] text-[#F59E0B] shrink-0" />
                            </div>
                        )}
                        {renderColorSection('Toolbar Color', toolbarPrimary, toolbarSecondary, 'tp', 'ts')}
                        {renderColorSection('Popups Color', popupPrimary, popupSecondary, 'pp', 'ps')}
                    </div>
                );
            })()}

            {/* ── Layout Color Customizer Popup ── */}
            <LayoutColorCustomizer
                colorPopup={colorPopup}
                setColorPopup={setColorPopup}
                colors={colors}
                setColors={setColors}
                onUpdateLayoutColors={onUpdateLayoutColors}
            />
                </div>
            </div>
        </div>
    );
};

export const LayoutDesignPanel = Layout;
export { Layout };
export default LayoutDesignPanel;
