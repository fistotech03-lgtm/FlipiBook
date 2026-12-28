import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Trash2,
  Loader2
} from 'lucide-react';
import Color from '../../../properties/FillStrokeProperties';
import Effect from '../../../properties/controls/Effect';
import { DEFAULT_FRAME_IMAGE } from '../utils/imageFramingUtils';
import { updateShapeMaskTransform, updateShapeMaskFilters, updateShapeMaskOpacity, applySvgGradientOrSolid } from '../utils/shapeMaskUtils';
import {
  clearFrameStroke, findSlotPath, getSlotFilters, getSlotId, getSlotPaths, isNoPaint, isSameSlots,
  prepareSlots, readSlots, setFrameGap, setSlotFill, setSlotRadius, setSlotStroke
} from '../utils/frameSlotUtils';
import { parseGradient } from '@shared/color';
import ImageAdjustmentModal, { AdjustmentIcon } from '../../../modals/ImageAdjustmentModal';
import { PropertySlider } from '../../../properties/controls/propertiesShared';
import { optimizeImageForWeb, shouldOptimizeImage } from '../../../../../utils/imageOptimizer';
import { createManagedBlobUrl } from '../../../../../utils';

const NO_FILTERS = { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, highlights: 0, shadows: 0 };

const ImageFramingProperties = ({ selectedElement: selectedNode, selectedLayerId, activePageIndex, updateElementAttribute, selectedElementProps }) => {
  // An undo can replace the frame on the page: always work on the one that is there now
  const selectedElement = selectedNode?.isConnected ? selectedNode : (document.getElementById(selectedLayerId) || selectedNode);
  const frameRef = useRef(selectedElement);
  frameRef.current = selectedElement;

  // What the page shows. Never edited by hand: every change is made on the page and read back.
  const [slots, setSlots] = useState(() => readSlots(selectedElement));
  const [gap, setGap] = useState(0);
  const refresh = useCallback(() => {
    const frame = frameRef.current?.isConnected ? frameRef.current : document.getElementById(selectedLayerId);
    if (!frame) return;
    const next = readSlots(frame);
    setSlots((prev) => (isSameSlots(prev, next) ? prev : next));
    setGap(parseFloat(frame.getAttribute('data-frame-gap')) || 0);
  }, [selectedLayerId]);

  const [activeSlotId, setActiveSlotId] = useState(null);
  const [hoverSlotId, setHoverSlotId] = useState(null);
  const [imageDims, setImageDims] = useState({}); // for images saved without their size
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustTargetSlotId, setAdjustTargetSlotId] = useState(null);
  const [compressingSlots, setCompressingSlots] = useState({});
  const slotReplaceRefs = useRef({});

  const activeSlot = slots.find((slot) => slot.id === activeSlotId) || null;
  const shownSlot = activeSlot || slots[0];
  // Sliders act on the active slot, or on all slots
  const getEditedPaths = () => (activeSlot ? [findSlotPath(selectedElement, activeSlot.id)].filter(Boolean) : getSlotPaths(selectedElement));

  const currentSlotFilters = getSlotFilters(slots.find((slot) => slot.id === adjustTargetSlotId));

  const applyFilters = (filters) => {
    const path = adjustTargetSlotId && selectedElement ? findSlotPath(selectedElement, adjustTargetSlotId) : null;
    if (!path) return;
    updateShapeMaskFilters({ selectedElement: path, filters, doc: selectedElement.ownerDocument || document });
    refresh();
    saveSoon(); // one undo step for a whole slider drag
  };
  const handleAdjustmentChange = (key, val) => applyFilters({ ...currentSlotFilters, [key]: val });
  const handleResetAllAdjustments = () => applyFilters(NO_FILTERS);

  const [openSubSection, setOpenSubSection] = useState('color');
  const [activeColorPicker, setActiveColorPicker] = useState(null);
  const [showStrokeSettings, setShowStrokeSettings] = useState(false);
  const [isStrokeStyleOpen, setIsStrokeStyleOpen] = useState(false);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0, width: 0 });
  const [strokeSettingsPos, setStrokeSettingsPos] = useState({ top: 0, right: 0 });
  const [isDashPosOpen, setIsDashPosOpen] = useState(false);
  const [activePopup, setActivePopup] = useState(null);
  const [showDetailedPicker, setShowDetailedPicker] = useState(false);

  const colorsOnPage = React.useMemo(() => {
    const doc = document.getElementById('main-flipbook-editor')?.contentDocument || document;
    const elements = doc.querySelectorAll('[data-fill-color], [data-stroke-color]');
    const colors = new Set();
    elements.forEach(el => {
      const fill = el.getAttribute('data-fill-color');
      const stroke = el.getAttribute('data-stroke-color');
      if (fill && fill !== 'none' && fill !== '#' && !fill.includes('gradient')) colors.add(fill.toUpperCase());
      if (stroke && stroke !== 'none' && stroke !== '#' && !stroke.includes('gradient')) colors.add(stroke.toUpperCase());
    });
    colors.add('#FFFFFF');
    colors.add('#000000');
    return Array.from(colors).slice(0, 12);
  }, [selectedElementProps, activePageIndex]);

  const frameBgFill = selectedElement?.getAttribute('data-frame-bg-fill') || 'none';

  const frameBgOpacity = parseFloat(selectedElement?.getAttribute('data-frame-bg-opacity') || '1') * 100;

  // No active slot: the frame's last border settings, or those of the first slot
  const firstSlot = slots[0];
  const frameStrokeAttr = selectedElement?.getAttribute('data-frame-stroke');
  const readFrame = (name, fallback) => selectedElement?.getAttribute(`data-frame-stroke-${name}`) ?? fallback;
  const strokeState = activeSlot || (frameStrokeAttr ? {
    stroke: isNoPaint(frameStrokeAttr) ? 'none' : frameStrokeAttr,
    strokeOpacity: parseFloat(readFrame('opacity', 1)) * 100,
    strokeWidth: isNoPaint(frameStrokeAttr) ? 0 : parseFloat(readFrame('width', firstSlot?.strokeWidth || 0)) || 0,
    strokePosition: readFrame('position', 'Outside'),
    dash: readFrame('dasharray', 'none'),
    linecap: readFrame('linecap', 'square'),
  } : firstSlot) || { stroke: 'none', strokeOpacity: 100, strokeWidth: 0, strokePosition: 'Outside', dash: 'none', linecap: 'square' };

  const resolvedFill = (activeSlot ? activeSlot.fill : frameBgFill) || 'none';
  const parsedFillGrad = resolvedFill.includes('gradient') ? parseGradient(resolvedFill) : null;
  const isDashed = Boolean(strokeState.dash && strokeState.dash !== 'none');
  const [dashLength, dashGap] = (isDashed ? strokeState.dash : '10,10').split(',').map((v) => parseInt(v, 10));

  const backgroundColor = {
    fill: resolvedFill,
    fillOpacity: activeSlot ? activeSlot.fillOpacity : frameBgOpacity,
    stroke: strokeState.stroke,
    strokeOpacity: strokeState.strokeOpacity,
    fillType: parsedFillGrad ? 'gradient' : 'solid',
    fillGradientType: parsedFillGrad ? parsedFillGrad.type.toLowerCase() : 'linear',
    fillStops: parsedFillGrad ? JSON.stringify(parsedFillGrad.stops.map(s => ({ color: s.color, offset: s.offset, opacity: s.opacity / 100 }))) : undefined,
    fillAngle: parsedFillGrad ? parsedFillGrad.angle || 0 : 0,
    fillRadius: parsedFillGrad ? parsedFillGrad.radius || 100 : 100,
    strokeType: 'solid',
    strokeWeight: strokeState.strokeWidth,
    strokeDashStyle: isDashed ? 'Dashed' : 'Solid',
    strokeDasharrayValue: strokeState.dash,
    strokeDashLength: dashLength || 10,
    strokeDashGap: Number.isFinite(dashGap) ? dashGap : (dashLength || 10),
    strokeLinecap: strokeState.linecap === 'round' ? 'round' : 'square',
    strokePosition: strokeState.strokePosition,
  };
  // One pick can send several updates in a row (colour, then width): each continues from the last
  const colorRef = useRef(backgroundColor);
  colorRef.current = backgroundColor;

  const handleSetBackgroundColor = (updater) => {
    if (!selectedElement) return;
    const prev = colorRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    colorRef.current = next;
    const dashOf = (c) => (c.strokeDashStyle === 'Dashed' ? (c.strokeDasharrayValue || `${c.strokeDashLength || 10},${c.strokeDashGap || 10}`) : 'none');

    // Only what was edited, so other settings of single slots stay as they are
    const fill = {};
    if (prev.fill !== next.fill) fill.fill = isNoPaint(next.fill) ? 'none' : next.fill;
    if (prev.fillOpacity !== next.fillOpacity) fill.fillOpacity = next.fillOpacity;
    const stroke = {};
    if (prev.stroke !== next.stroke) stroke.stroke = isNoPaint(next.stroke) ? 'none' : next.stroke;
    if (prev.strokeOpacity !== next.strokeOpacity) stroke.strokeOpacity = next.strokeOpacity;
    if (prev.strokeWeight !== next.strokeWeight) stroke.strokeWidth = parseFloat(next.strokeWeight) || 0;
    if (prev.strokePosition !== next.strokePosition) stroke.strokePosition = next.strokePosition;
    if (dashOf(prev) !== dashOf(next)) stroke.dash = dashOf(next);
    if (prev.strokeLinecap !== next.strokeLinecap) stroke.linecap = next.strokeLinecap;
    const hasFill = Object.keys(fill).length > 0;
    const hasStroke = Object.keys(stroke).length > 0;
    if (!hasFill && !hasStroke) return;

    const base = {
      stroke: isNoPaint(next.stroke) ? 'none' : next.stroke,
      strokeOpacity: next.strokeOpacity,
      strokeWidth: parseFloat(next.strokeWeight) || 0,
      strokePosition: next.strokePosition,
      dash: dashOf(next),
      linecap: next.strokeLinecap,
    };
    const paths = getEditedPaths();
    if (hasFill) paths.forEach((path) => setSlotFill(selectedElement, path, fill));
    if (hasStroke) {
      // Older pages have the border on the frame: move it to every slot before removing it there
      const edited = new Set(paths);
      getSlotPaths(selectedElement).forEach((path) => {
        if (edited.has(path)) setSlotStroke(selectedElement, path, stroke, base);
        else if (selectedElement.hasAttribute('stroke')) setSlotStroke(selectedElement, path, {}, base);
      });
      clearFrameStroke(selectedElement);
    }

    if (!activeSlot) {
      if (fill.fill !== undefined) selectedElement.setAttribute('data-frame-bg-fill', fill.fill);
      if (fill.fillOpacity !== undefined) selectedElement.setAttribute('data-frame-bg-opacity', String(fill.fillOpacity / 100));
      if (hasStroke) {
        Object.entries({
          'data-frame-stroke': base.stroke,
          'data-frame-stroke-opacity': base.strokeOpacity / 100,
          'data-frame-stroke-width': base.strokeWidth,
          'data-frame-stroke-position': base.strokePosition,
          'data-frame-stroke-dasharray': base.dash,
          'data-frame-stroke-linecap': base.linecap,
        }).forEach(([name, v]) => selectedElement.setAttribute(name, String(v)));
      }
      const boundary = selectedElement.querySelector('.frame-bg-rect');
      if (boundary && hasFill) {
        applySvgGradientOrSolid({
          targetEl: boundary,
          fillVal: isNoPaint(next.fill) ? 'none' : next.fill,
          fillOp: (next.fillOpacity / 100).toString(),
          idPrefix: `grad-${selectedLayerId}-frame-bg`,
          doc: selectedElement.ownerDocument || document,
          svgRoot: selectedElement.closest('svg')
        });
      }
    }

    refresh();
    syncDomChanges();
  };

  const activeEffects = [];
  if (selectedElementProps?.['data-effect-drop-shadow'] === 'true') activeEffects.push('Drop Shadow');

  const handleSetActiveEffects = (updater) => {
    const currentActive = [];
    if (selectedElementProps?.['data-effect-drop-shadow'] === 'true') currentActive.push('Drop Shadow');

    const next = typeof updater === 'function' ? updater(currentActive) : updater;
    const updates = {};
    const hasDropShadow = next.includes('Drop Shadow');

    if ((selectedElementProps?.['data-effect-drop-shadow'] === 'true') !== hasDropShadow) updates['data-effect-drop-shadow'] = hasDropShadow ? 'true' : 'false';

    if (Object.keys(updates).length > 0) updateElementAttribute(activePageIndex, selectedLayerId, updates);
  };

  const effectSettings = {
    'Drop Shadow': {
      x: parseInt(selectedElementProps?.['data-effect-drop-shadow-x'] || 2),
      y: parseInt(selectedElementProps?.['data-effect-drop-shadow-y'] || 2),
      blur: parseInt(selectedElementProps?.['data-effect-drop-shadow-blur'] || 4),
      spread: parseInt(selectedElementProps?.['data-effect-drop-shadow-spread'] || 0),
      color: selectedElementProps?.['data-effect-drop-shadow-color'] || '#000000',
      opacity: parseInt(selectedElementProps?.['data-effect-drop-shadow-opacity'] || 35),
    }
  };

  const handleSetEffectSettings = (updater) => {
    const next = typeof updater === 'function' ? updater(effectSettings) : updater;
    if (!next) return;
    const updates = {};
    if (next['Drop Shadow'] && effectSettings['Drop Shadow']) {
      const type = 'Drop Shadow';
      const prefix = 'drop-shadow';
      if (next[type].x !== undefined && effectSettings[type].x !== next[type].x) updates[`data-effect-${prefix}-x`] = next[type].x.toString();
      if (next[type].y !== undefined && effectSettings[type].y !== next[type].y) updates[`data-effect-${prefix}-y`] = next[type].y.toString();
      if (next[type].blur !== undefined && effectSettings[type].blur !== next[type].blur) updates[`data-effect-${prefix}-blur`] = next[type].blur.toString();
      if (next[type].spread !== undefined && effectSettings[type].spread !== next[type].spread) updates[`data-effect-${prefix}-spread`] = next[type].spread.toString();
      if (next[type].color !== undefined && effectSettings[type].color !== next[type].color) updates[`data-effect-${prefix}-color`] = next[type].color;
      if (next[type].opacity !== undefined && effectSettings[type].opacity !== next[type].opacity) updates[`data-effect-${prefix}-opacity`] = next[type].opacity.toString();
    }

    if (Object.keys(updates).length > 0) updateElementAttribute(activePageIndex, selectedLayerId, updates);
  };

  useEffect(() => {
    if (!selectedElement) return;
    setActiveSlotId(null);
    setHoverSlotId(null);

    // Clean up any stale boundary rectangle
    if (!(parseFloat(selectedElement.getAttribute('data-frame-padding')) > 0)) {
      selectedElement.querySelectorAll('.frame-bg-rect').forEach((el) => el.remove());
    }
    prepareSlots(selectedElement);
    refresh();

    // Follow every change on the page: undo / redo, crop, resize, other panels
    let frameId = null;
    const observer = new MutationObserver(() => {
      if (frameId === null) frameId = requestAnimationFrame(() => { frameId = null; refresh(); });
    });
    observer.observe(selectedElement.closest('.page-svg-container') || selectedElement, { childList: true, subtree: true, attributes: true });

    // Slots can be hovered and picked on the canvas
    const slotAt = (e) => {
      const paths = getSlotPaths(selectedElement);
      return paths.length > 1 && paths.includes(e.target) ? getSlotId(e.target) : null;
    };
    const onOver = (e) => setHoverSlotId(slotAt(e));
    const onLeave = () => setHoverSlotId(null);
    const onClick = (e) => {
      const id = slotAt(e);
      if (!id) return;
      e.stopPropagation();
      e.preventDefault();
      setActiveSlotId((prev) => (prev === id ? null : id));
    };
    selectedElement.addEventListener('mouseover', onOver);
    selectedElement.addEventListener('mouseleave', onLeave);
    selectedElement.addEventListener('click', onClick);

    return () => {
      if (frameId !== null) cancelAnimationFrame(frameId);
      observer.disconnect();
      selectedElement.removeEventListener('mouseover', onOver);
      selectedElement.removeEventListener('mouseleave', onLeave);
      selectedElement.removeEventListener('click', onClick);
    };
  }, [selectedElement, selectedLayerId, refresh]);

  // Dashed outline around the hovered and the active slot
  useEffect(() => {
    if (!selectedElement || slots.length < 2) return;
    const outlines = [...new Set([activeSlotId, hoverSlotId])].map((id) => {
      const path = id && findSlotPath(selectedElement, id);
      if (!path) return null;
      const outline = path.cloneNode(false);
      ['id', 'mask', 'style', 'filter', 'stroke-opacity', 'stroke-linecap', 'data-stroke-position', 'data-stroke-width', 'data-pattern-id'].forEach((name) => outline.removeAttribute(name));
      Object.entries({
        'data-highlight-id': `highlight-${id}`, 'pointer-events': 'none', fill: 'none', stroke: '#2563eb', 'stroke-width': '2',
        'vector-effect': 'non-scaling-stroke', 'stroke-dasharray': '4,5'
      }).forEach(([name, v]) => outline.setAttribute(name, v));
      selectedElement.appendChild(outline);
      return outline;
    });
    return () => outlines.forEach((outline) => outline?.remove());
  }, [selectedElement, activeSlotId, hoverSlotId, slots]);

  const processFileForSlot = async (file, slotId, customName = null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Only Image formats are allowed for slots.');
      return;
    }
    const fileName = customName || file.name || 'Image Name .jpg';

    // Set circular spinner state for this slot
    setCompressingSlots(prev => ({ ...prev, [slotId]: true }));

    try {
      let finalBlobUrl = null;
      let imgWidth = 0;
      let imgHeight = 0;
      let compBytes = file.size;

      if (shouldOptimizeImage(file)) {
        try {
          const opt = await optimizeImageForWeb(file, { maxDimension: 3840, quality: 0.94 });
          if (opt?.file || opt?.blob) {
            finalBlobUrl = createManagedBlobUrl(opt.file || opt.blob, 'framing_slot');
            imgWidth = opt.width;
            imgHeight = opt.height;
            compBytes = opt.compressedSize || opt.file?.size || compBytes;
          }
        } catch (optErr) {
          console.warn('[ImageFramingProperties] Optimization error, falling back:', optErr);
        }
      }

      if (!finalBlobUrl) {
        finalBlobUrl = createManagedBlobUrl(file, 'framing_slot');
      }

      if (!finalBlobUrl) return;

      if (!imgWidth || !imgHeight) {
        await new Promise((resolve) => {
          const img = new window.Image();
          img.onload = () => {
            imgWidth = img.width;
            imgHeight = img.height;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = finalBlobUrl;
        });
      }

      const fileSizeFormatted = compBytes
        ? (compBytes >= 1024 * 1024
          ? `${(compBytes / (1024 * 1024)).toFixed(1)}MB`
          : `${Math.max(1, Math.round(compBytes / 1024))}KB`)
        : '250KB';

      // Do NOT revoke the previous slot blob URL: undo/redo snapshots still reference it, and a
      // revoked URL comes back as a broken image after Ctrl+Z. Memory stays bounded by the
      // registry's LRU cap (blobUrlRegistry MAX_ACTIVE_BLOB_URLS).

      updateSlotImage(slotId, finalBlobUrl, fileName, fileSizeFormatted);
    } catch (err) {
      console.error('[ImageFramingProperties] Failed to process slot file:', err);
    } finally {
      setCompressingSlots(prev => {
        const next = { ...prev };
        delete next[slotId];
        return next;
      });
    }
  };

  const handleDeleteSlotImage = (slotId) => {
    if (!selectedElement) return;
    // Keep the old blob URL alive — undo restores HTML that still points at it.
    updateSlotImage(slotId, DEFAULT_FRAME_IMAGE);
  };

  const handleImageDrop = async (e, slotId) => {
    e.preventDefault();
    e.stopPropagation();
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processFileForSlot(files[0], slotId);
    }
  };

  const handleFileChange = async (e, slotId) => {
    const file = e.target.files?.[0];
    if (file) {
      processFileForSlot(file, slotId);
    }
    e.target.value = '';
  };

  const syncDomChanges = () => {
    if (!selectedElement) return;
    window.__skipCanvasUpdateForPage = activePageIndex;
    let svgRoot = selectedElement;
    while (svgRoot && svgRoot.tagName?.toLowerCase() !== 'svg') {
      svgRoot = svgRoot.parentElement;
    }
    if (svgRoot) {
      const cloneSvg = svgRoot.cloneNode(true);
      cloneSvg.querySelectorAll('[data-highlight-id], #ghost-layer').forEach(el => el.remove());
      const serializer = new XMLSerializer();
      const html = serializer.serializeToString(cloneSvg);
      updateElementAttribute(activePageIndex, selectedLayerId, '__dom_sync__', html);
    }
  };

  // Slider moves and typed numbers are saved shortly after the last change
  const saveTimerRef = useRef(null);
  const syncRef = useRef(syncDomChanges);
  syncRef.current = syncDomChanges;
  const flushSave = useCallback(() => {
    if (saveTimerRef.current === null) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    syncRef.current();
  }, []);
  const saveSoon = () => {
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(flushSave, 250);
  };
  useEffect(() => () => flushSave(), [selectedElement, flushSave]);

  // Runs `apply` with a valid number, and only when the shown value really changes
  const onSlider = (shown, min, max, apply) => (raw) => {
    const val = Math.min(max, Math.max(min, parseFloat(raw)));
    if (!selectedElement || !Number.isFinite(val) || val === shown) return;
    apply(val);
    refresh();
    saveSoon();
  };

  const changeGap = onSlider(gap, 0, 50, (val) => setFrameGap(selectedElement, val));

  const changeRadius = onSlider(shownSlot?.radius || 0, 0, 100, (val) => {
    getEditedPaths().forEach((path) => setSlotRadius(path, val));
    if (gap > 0) setFrameGap(selectedElement, gap); // the partition follows the corners
  });

  const changeOpacity = onSlider(shownSlot?.opacity ?? 100, 0, 100, (val) => {
    getEditedPaths().forEach((path) => updateShapeMaskOpacity({ selectedElement: path, opacity: val }));
  });

  const changeRotation = onSlider(shownSlot?.rotation || 0, -180, 180, (val) => {
    getEditedPaths().forEach((path) => updateShapeMaskTransform({ selectedElement: path, angle: val }));
  });

  const updateSlotImage = (patternId, dataUrl, fileName = null, fileSize = null) => {
    if (!selectedElement) return;

    let svgRoot = selectedElement;
    while (svgRoot && svgRoot.tagName?.toLowerCase() !== 'svg') {
      svgRoot = svgRoot.parentElement;
    }
    const doc = selectedElement.ownerDocument || document;

    const allPatterns = new Set();
    selectedElement.querySelectorAll?.(`pattern[id="${patternId}"]`).forEach(p => allPatterns.add(p));
    if (svgRoot) {
      svgRoot.querySelectorAll?.(`pattern[id="${patternId}"]`).forEach(p => allPatterns.add(p));
    }
    const docP = doc.getElementById?.(patternId) || document.getElementById?.(patternId);
    if (docP && docP.tagName?.toLowerCase() === 'pattern') allPatterns.add(docP);

    if (allPatterns.size === 0) return;

    const shapeEl = findSlotPath(selectedElement, patternId);
    if (!shapeEl) return;

    const isDefault = dataUrl === DEFAULT_FRAME_IMAGE || !dataUrl;

    const img = new window.Image();
    img.onload = () => {
      const imgW = img.width;
      const imgH = img.height;

      if (isDefault) {
        shapeEl.removeAttribute('data-mask-enabled');
        shapeEl.removeAttribute('data-slot-original-url');
        shapeEl.removeAttribute('data-slot-image-name');
        shapeEl.removeAttribute('data-slot-image-size');
        shapeEl.removeAttribute('data-slot-image-meta');
        shapeEl.removeAttribute('data-masked-image-url');
        // An empty slot starts fresh: the settings belonged to the deleted image
        shapeEl.removeAttribute('data-slot-opacity');
        updateShapeMaskFilters({ selectedElement: shapeEl, filters: NO_FILTERS, doc });
      } else {
        shapeEl.setAttribute('data-mask-enabled', 'true');
        shapeEl.setAttribute('data-masked-image-url', dataUrl);
        shapeEl.setAttribute('data-slot-original-url', dataUrl);
        if (fileName) shapeEl.setAttribute('data-slot-image-name', fileName);
        if (fileSize) shapeEl.setAttribute('data-slot-image-size', fileSize);
        shapeEl.setAttribute('data-slot-image-meta', `${imgW} X ${imgH}`);
        shapeEl.setAttribute('data-slot-pan-x', '0');
        shapeEl.setAttribute('data-slot-pan-y', '0');
        shapeEl.setAttribute('data-slot-zoom', '1');
      }

      allPatterns.forEach(pattern => {
        let bgRect = pattern.querySelector('rect.mask-bg-fill');
        if (!bgRect) {
          bgRect = (pattern.ownerDocument || document).createElementNS('http://www.w3.org/2000/svg', 'rect');
          bgRect.setAttribute('class', 'mask-bg-fill');
          bgRect.setAttribute('width', '1');
          bgRect.setAttribute('height', '1');
          bgRect.setAttribute('x', '0');
          bgRect.setAttribute('y', '0');
          const curFill = selectedElement.getAttribute('data-frame-bg-fill') || 'none';
          bgRect.setAttribute('fill', curFill !== '#' ? curFill : 'none');
          const curOp = selectedElement.getAttribute('data-frame-bg-opacity');
          if (curOp) bgRect.setAttribute('fill-opacity', curOp);
          pattern.insertBefore(bgRect, pattern.firstChild);
        }

        let imageNode = pattern.querySelector('image, img');
        const useNode = pattern.querySelector('use');

        if (useNode) {
          const href = useNode.getAttribute('href') || useNode.getAttribute('xlink:href') || '';
          if (href.startsWith('#')) {
            const refTargetId = href.substring(1);
            const refImgs = (svgRoot || doc).querySelectorAll?.(`image[id="${refTargetId}"], img[id="${refTargetId}"]`);
            refImgs?.forEach(refImg => {
              refImg.setAttribute('href', dataUrl);
              refImg.setAttribute('xlink:href', dataUrl);
            });
          }
          if (!imageNode) {
            imageNode = (pattern.ownerDocument || document).createElementNS('http://www.w3.org/2000/svg', 'image');
            pattern.removeChild(useNode);
            pattern.appendChild(imageNode);
          } else {
            useNode.remove();
          }
        } else if (!imageNode) {
          imageNode = (pattern.ownerDocument || document).createElementNS('http://www.w3.org/2000/svg', 'image');
          pattern.appendChild(imageNode);
        }

        imageNode.setAttribute('href', dataUrl);
        imageNode.setAttribute('xlink:href', dataUrl);
        // Real size of the new image, so it isn't stretched to the shape of the last one
        imageNode.setAttribute('width', imgW || 600);
        imageNode.setAttribute('height', imgH || 600);
        imageNode.style.setProperty('image-rendering', 'auto');
        if (isDefault) imageNode.removeAttribute('opacity');

        const curOpacity = shapeEl.getAttribute('data-slot-opacity');
        if (curOpacity !== null && curOpacity !== undefined && curOpacity !== '') {
          const dec = Math.max(0, Math.min(1, parseFloat(curOpacity) / 100)).toString();
          imageNode.setAttribute('opacity', dec);
        }
      });

      updateShapeMaskTransform({
        selectedElement: shapeEl,
        panX: 0,
        panY: 0,
        zoom: 1,
        ...(isDefault ? { angle: 0 } : {})
      });

      refresh();
      syncDomChanges();
    };
    img.src = dataUrl;
  };



  return (
    <div className="flex flex-col gap-[1.2vw] font-sans select-none text-gray-800">
      {/* Title Header */}
      <div className="flex items-center gap-[0.8vw] mb-[0.25vw]">
        <span className="text-[0.9vw] font-semibold text-gray-900 whitespace-nowrap">
          Image Framing Properties
        </span>
        <div className="flex-1 h-[1px] bg-gray-200" />
      </div>

      {/* ── Images Slots List ── */}
      {slots.length > 0 && (
        <div className="flex flex-col gap-[0.6vw]">
          {slots.map((slot, idx) => {
            const isSelected = activeSlotId === slot.id;
            const hasUploaded = slot.custom;
            const details = [slot.meta || imageDims[slot.image], slot.size].filter(Boolean).join(' • ');

            return (
              <div
                key={slot.id}
                onClick={() => setActiveSlotId((prev) => (prev === slot.id ? null : slot.id))}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => handleImageDrop(e, slot.id)}
                className={`flex items-center gap-[0.9vw] p-[0.8vw] bg-white rounded-[0.55vw] border shadow-2xs transition-all cursor-pointer ${
                  isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/20 shadow-xs'
                    : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50/50'
                }`}
              >
                {/* Thumbnail - Clicking the image box opens the picker */}
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!compressingSlots[slot.id]) {
                      slotReplaceRefs.current[slot.id]?.click();
                    }
                  }}
                  className="relative w-[7.6vw] h-[5.6vw] rounded-[0.45vw] overflow-hidden bg-gray-50 border border-gray-200 flex-shrink-0 flex items-center justify-center shadow-2xs group cursor-pointer hover:border-[#4D47FF] transition-all"
                  title="Click to select image"
                >
                  <img
                    src={slot.image || DEFAULT_FRAME_IMAGE}
                    alt={slot.name || `Slot ${idx + 1}`}
                    onLoad={(e) => {
                      const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                      if (hasUploaded && !slot.meta && w && !imageDims[slot.image]) setImageDims((prev) => ({ ...prev, [slot.image]: `${w} X ${h}` }));
                    }}
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />

                  {/* Circular Spinner while compressing / processing */}
                  {compressingSlots[slot.id] && (
                    <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center z-20">
                      <Loader2 className="w-[1.4vw] h-[1.4vw] text-white animate-spin" />
                      <span className="text-[0.62vw] text-white font-medium mt-[0.2vw]">Compressing...</span>
                    </div>
                  )}

                  {/* Adjustment Icon Button (Top Right) - only shown when custom image is uploaded */}
                  {hasUploaded && (
                    <button
                      type="button"
                      data-adjustment-trigger="true"
                      disabled={Boolean(compressingSlots[slot.id])}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAdjustTargetSlotId(slot.id);
                        setShowAdjustModal(prev => (adjustTargetSlotId === slot.id ? !prev : true));
                      }}
                      className={`absolute top-[0.35vw] right-[0.35vw] w-[1.7vw] h-[1.7vw] rounded-[0.35vw] shadow-md border flex items-center justify-center hover:scale-105 active:scale-95 transition-all cursor-pointer z-10 ${
                        showAdjustModal && adjustTargetSlotId === slot.id
                          ? 'bg-gray-100 text-gray-900 border-gray-300'
                          : 'bg-white text-gray-800 border-gray-100 hover:bg-gray-50'
                      }`}
                      title="Image Adjustments"
                    >
                      <AdjustmentIcon className="w-[0.95vw] h-[0.95vw]" />
                    </button>
                  )}
                </div>

                {/* Info & Actions */}
                <div className="flex flex-col flex-1 min-w-0 justify-between py-[0.15vw]">
                  <div className="flex flex-col gap-[0.2vw]">
                    {hasUploaded ? (
                      <>
                        <span className="text-[0.82vw] font-semibold text-gray-900 truncate" title={slot.name}>
                          {slot.name}
                        </span>
                        <span className="text-[0.75vw] text-gray-500 font-medium truncate">
                          {compressingSlots[slot.id] ? 'Loading image...' : details}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[0.82vw] font-semibold text-gray-700">
                          Slot {idx + 1}
                        </span>
                        <span className="text-[0.72vw] text-gray-400 font-normal">
                          {compressingSlots[slot.id] ? 'Loading image...' : 'No image uploaded'}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-[0.5vw] mt-[0.7vw]">
                    <button
                      type="button"
                      disabled={Boolean(compressingSlots[slot.id])}
                      onClick={(e) => {
                        e.stopPropagation();
                        slotReplaceRefs.current[slot.id]?.click();
                      }}
                      className={`px-[0.7vw] h-[1.9vw] text-[0.8vw] font-medium rounded-[0.4vw] border shadow-2xs transition-colors flex items-center gap-[0.3vw] ${
                        compressingSlots[slot.id]
                          ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                          : 'bg-white hover:bg-gray-50 text-gray-700 border-gray-300 hover:border-gray-400 cursor-pointer'
                      }`}
                    >
                      {compressingSlots[slot.id] && <Loader2 className="w-[0.75vw] h-[0.75vw] animate-spin" />}
                      <span>
                        {compressingSlots[slot.id]
                          ? 'Compressing...'
                          : hasUploaded
                            ? 'Replace image'
                            : 'Upload image'}
                      </span>
                    </button>
                    {hasUploaded && (
                      <button
                        type="button"
                        disabled={Boolean(compressingSlots[slot.id])}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSlotImage(slot.id);
                        }}
                        className="h-[1.9vw] px-[0.5vw] bg-white hover:bg-red-50 text-gray-500 hover:text-red-600 rounded-[0.4vw] border border-gray-300 shadow-2xs hover:border-red-200 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Delete image"
                      >
                        <Trash2 className="w-[0.85vw] h-[0.85vw]" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Hidden File Input for this slot */}
                <input
                  type="file"
                  ref={(el) => (slotReplaceRefs.current[slot.id] = el)}
                  className="hidden"
                  accept="image/*"
                  onChange={(e) => handleFileChange(e, slot.id)}
                />
              </div>
            );
          })}
        </div>
      )}

      {slots.length === 0 && (
        <div className="text-[0.8vw] text-gray-500 text-center py-[2vw]">
          No image slots found in this frame.
        </div>
      )}

      {/* ── 3. Properties Sliders ── */}
      <div className="flex flex-col gap-[0.4vw]">
        {slots.length > 1 && (
          <PropertySlider 
            label="Partition" 
            value={gap} 
            onChange={changeGap} 
            onPointerUp={flushSave}
            min={0}
            max={50}
          />
        )}

        {(activeSlot ? activeSlot.tag === 'rect' : slots.some(s => s.tag === 'rect')) && (
          <PropertySlider 
            label="Corner" 
            value={shownSlot?.radius || 0} 
            onChange={changeRadius}
            onPointerUp={flushSave}
            min={0}
            max={100}
          />
        )}

        <PropertySlider 
          label="Opacity" 
          value={shownSlot?.opacity ?? 100} 
          onChange={changeOpacity} 
          onPointerUp={flushSave}
          min={0} 
          max={100} 
          unit="%"
        />

        <PropertySlider 
          label="Rotation" 
          value={shownSlot?.rotation || 0} 
          onChange={changeRotation} 
          onPointerUp={flushSave}
          min={-180} 
          max={180} 
          unit="°"
        />
      </div>

      {/* ===================== 4. APPEARANCE: COLOR ===================== */}
      <Color
        openSubSection={openSubSection}
        setOpenSubSection={setOpenSubSection}
        backgroundColor={backgroundColor}
        setBackgroundColor={handleSetBackgroundColor}
        activeColorPicker={activeColorPicker}
        setActiveColorPicker={setActiveColorPicker}
        showStrokeSettings={showStrokeSettings}
        setShowStrokeSettings={setShowStrokeSettings}
        isStrokeStyleOpen={isStrokeStyleOpen}
        setIsStrokeStyleOpen={setIsStrokeStyleOpen}
        dropdownPos={dropdownPos}
        setDropdownPos={setDropdownPos}
        strokeSettingsPos={strokeSettingsPos}
        setStrokeSettingsPos={setStrokeSettingsPos}
        isDashPosOpen={isDashPosOpen}
        setIsDashPosOpen={setIsDashPosOpen}
        activePopup={activePopup}
        setActivePopup={setActivePopup}
        colorsOnPage={colorsOnPage}
        showDetailedPicker={showDetailedPicker}
        setShowDetailedPicker={setShowDetailedPicker}
        hideFill={false}
        noAccordion={true}
      />

      {/* ===================== 5. APPEARANCE: EFFECTS ===================== */}
      <Effect
        isShape={true}
        openSubSection={openSubSection}
        setOpenSubSection={setOpenSubSection}
        activeEffects={activeEffects}
        setActiveEffects={handleSetActiveEffects}
        effectSettings={effectSettings}
        setEffectSettings={handleSetEffectSettings}
        activeColorPicker={activeColorPicker}
        setActiveColorPicker={setActiveColorPicker}
        showDetailedPicker={showDetailedPicker}
        setShowDetailedPicker={setShowDetailedPicker}
        hideBlur={true}
        hideInnerShadow={true}
        noAccordion={true}
      />

      {/* ===================== IMAGE ADJUSTMENT MODAL ===================== */}
      <ImageAdjustmentModal
        isOpen={showAdjustModal}
        onClose={() => {
          setShowAdjustModal(false);
          setAdjustTargetSlotId(null);
        }}
        filters={currentSlotFilters}
        onChange={handleAdjustmentChange}
        onResetAll={handleResetAllAdjustments}
      />

      {/* CUSTOM CSS */}
      <style>{`
        .hide-opacity-bar .space-y-\\[1vw\\] > div:nth-child(2) {
          display: none !important;
        }
        input[type='range']:not(.element-slider-input) {
          position: relative;
        }
        input[type='range']:not(.element-slider-input)::before {
          content: ""; position: absolute; top: -0.75vw; bottom: -0.75vw; left: 0; right: 0; cursor: pointer; z-index: 1;
        }
        input[type='range']:not(.element-slider-input)::-webkit-slider-thumb {
          -webkit-appearance: none;
          height: 1.1vw;
          width: 1.1vw;
          border-radius: 50%;
          background: #ffffff;
          border: 0.1vw solid #e5e7eb;
          box-shadow: 0 0.1vw 0.3vw rgba(0,0,0,0.1);
          cursor: pointer;
          position: relative;
          z-index: 2;
        }
        input[type='range']:not(.element-slider-input).blue-thumb::-webkit-slider-thumb {
          background: #6366f1;
          border-color: #6366f1;
          height: 0.8vw;
          width: 0.8vw;
        }
        .no-spin::-webkit-inner-spin-button, .no-spin::-webkit-outer-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        body.is-scrubbing, body.is-scrubbing * {
          cursor: none !important;
          user-select: none !important;
        }
        .hide-cursor, .hide-cursor * {
          cursor: none !important;
        }
        .virtual-scrub-cursor {
          position: fixed;
          pointer-events: none;
          z-index: 100000;
          width: 2vw;
          height: 2vw;
          margin-left: -1vw;
          margin-top: -1vw;
          display: flex;
          align-items: center;
          justify-content: center;
          filter: drop-shadow(0 0.1vw 0.2vw rgba(0,0,0,0.3));
        }
      `}</style>
    </div>
  );
};

export default ImageFramingProperties;
