import React, { useState, useEffect, useRef, useCallback, useMemo, useId } from "react";
import { useBookColors } from './context/bookColorsContext';
import CustomColorPicker from './CustomColorPicker';
import ColorPalettePanel from './ColorPalettePanel';
import {
  rgbToHex,
  hexToRgb,
  normalizeColorForMatch,
  hexToHsv,
  hsvToHex,
} from './utils/colorConversion';
import {
  getColorAtOffset,
  generateGradientString,
  parseGradient,
} from './utils/gradientUtils';
import {
  solidPalette,
  defaultGradientPresets,
} from './constants/colorPresets';
import { useColorDrag } from './hooks/useColorDrag';
import { usePopupDrag } from './hooks/usePopupDrag';

export {
  rgbToHex,
  hexToRgb,
  getColorAtOffset,
  generateGradientString,
  solidPalette,
  defaultGradientPresets,
  parseGradient,
  normalizeColorForMatch,
  hexToHsv,
  hsvToHex,
};

export default function ColorPicker({
  color,
  onChange: onChangeProp,
  noneValue = 'none', // what "no colour" is reported as ('transparent' where the colour goes into CSS)
  opacity,
  onOpacityChange,
  onClose,
  className,
  style,
  colorsOnPage = [],
  hidePalette = false,
  initialView = "palette",
  disableGradient = false,
  disableSolid = false,
  solidPalette: propSolidPalette,
  gradientPresets: propGradientPresets,
  title = "Colors Pallet",
  showColorsOnPage,
  triggerRef,
  ...props
}) {
  const instanceId = useId();
  const onChange = useCallback((value, ...rest) => {
    const isNone = typeof value === 'string' && /^\s*(none|#)?\s*$/i.test(value);
    onChangeProp?.(isNone ? noneValue : value, ...rest);
  }, [onChangeProp, noneValue]);
  const bookColors = useBookColors();
  const normalizedColor = useMemo(() => normalizeColorForMatch(color), [color]);
  const [view, setView] = useState(hidePalette ? "custom" : initialView); // "palette" or "custom"
  const [mode, setMode] = useState(disableSolid ? "gradient" : (color?.includes("gradient") && !disableGradient ? "gradient" : "solid"));
  const [hsv, setHsv] = useState(() => hexToHsv(color || "#ffffff"));

  // Gradient state
  const [gradientType, setGradientType] = useState("Linear");
  const [gradientStops, setGradientStops] = useState([
    { color: '#63D0CD', offset: 0, opacity: 100 },
    { color: '#4B3EFE', offset: 100, opacity: 100 }
  ]);
  const [gradientAngle, setGradientAngle] = useState(0);
  const [gradientRadius, setGradientRadius] = useState(100);
  const [editingStopIndex, setEditingStopIndex] = useState(null);
  const ignoreClickRef = useRef(false);
  const containerRef = useRef(null);
  const lastGeneratedColor = useRef(null);
  const hsvRef = useRef(hsv);
  hsvRef.current = hsv;
  const isDraggingColorRef = useRef(false);
  const solidColorFallbackRef = useRef(null);

  const activeSolidPalette = propSolidPalette || solidPalette;
  const activeGradientPresets = propGradientPresets || defaultGradientPresets;

  // Dragging state for main & custom popups
  const { position: dragPosition, isDragging: isPopupDragging, onPointerDown: handlePopupPointerDown } = usePopupDrag(containerRef);
  const { position: customDragPosition, isDragging: isCustomPopupDragging, onPointerDown: handleCustomPopupPointerDown } = usePopupDrag(containerRef, { stopPropagation: true });

  useEffect(() => {
    const handleOutsideClick = (e) => {
      // If clicking inside the ColorPicker, do nothing
      if (containerRef.current && containerRef.current.contains(e.target)) return;

      // If clicking trigger element or trigger class, don't close
      if (triggerRef?.current && triggerRef.current.contains(e.target)) return;
      if (e.target.closest('.color-box-trigger, .color-box, .color-picker-trigger, [data-color-picker-trigger], #stroke-settings-popup')) return;

      // If we just hid the custom palette, eat trailing events
      if (ignoreClickRef.current) {
        e.stopPropagation();
        e.stopImmediatePropagation();
        return;
      }

      if (e.type === 'mousedown' || e.type === 'pointerdown') {
        if (onClose) {
          onClose();
        }
      }
    };

    const events = ["mousedown", "pointerdown", "mouseup", "pointerup", "click"];
    events.forEach(evt => document.addEventListener(evt, handleOutsideClick, true));
    return () => {
      events.forEach(evt => document.removeEventListener(evt, handleOutsideClick, true));
    };
  }, [view, hidePalette, onClose, triggerRef]);

  const displayColors = useMemo(() => {
    const colors = new Set();

    // 1. Outside book editor: respect explicit colorsOnPage prop if provided
    if (!Array.isArray(bookColors) && colorsOnPage && Array.isArray(colorsOnPage) && colorsOnPage.length > 0) {
      colorsOnPage.forEach(c => {
        if (typeof c === 'string' && c.startsWith('#')) colors.add(c.toUpperCase());
      });
      return Array.from(colors).slice(0, 12);
    }

    if (showColorsOnPage === false) {
      return [];
    }

    // 2. Inside book editor: merge book-wide colors (all pages) + any parent-passed colorsOnPage
    if (Array.isArray(bookColors) && bookColors.length > 0) {
      bookColors.forEach((c) => {
        if (typeof c === 'string' && c.startsWith('#')) colors.add(c.toUpperCase());
      });
    }
    if (colorsOnPage && Array.isArray(colorsOnPage) && colorsOnPage.length > 0) {
      colorsOnPage.forEach((c) => {
        if (typeof c === 'string' && c.startsWith('#')) colors.add(c.toUpperCase());
      });
    }

    // 3. Also extract live DOM colors from active page so unsaved edits appear immediately
    const addColor = (c) => {
      if (!c || typeof c !== 'string' || c === 'none' || c === 'transparent' || c.includes('url(') || c.includes('gradient')) return;
      let hex = c.trim().toLowerCase();
      if (hex.startsWith('rgb')) {
        const match = hex.match(/\d+/g);
        if (match && match.length >= 3) {
          hex = rgbToHex(parseInt(match[0]), parseInt(match[1]), parseInt(match[2])).toLowerCase();
        }
      }
      if (hex.startsWith('#')) {
        if (hex.length === 4) hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
        colors.add(hex.toUpperCase().substring(0, 7));
      }
    };

    if (typeof document !== 'undefined') {
      const flipbookIframe = document.getElementById('main-flipbook-editor');
      const doc = flipbookIframe?.contentDocument;
      let elements = [];
      if (doc) {
        elements = Array.from(doc.querySelectorAll('*'));
      } else {
        const pageContainers = document.querySelectorAll('.page-svg-container');
        if (pageContainers.length > 0) {
          pageContainers.forEach(container => {
            elements.push(...Array.from(container.querySelectorAll('*')));
          });
        }
      }

      elements.forEach(el => {
        addColor(el.getAttribute('fill'));
        addColor(el.getAttribute('stroke'));
        addColor(el.getAttribute('color'));
        addColor(el.getAttribute('data-fill-color'));
        addColor(el.getAttribute('data-stroke-color'));
        if (el.style) {
          addColor(el.style.fill);
          addColor(el.style.stroke);
          addColor(el.style.color);
          addColor(el.style.backgroundColor);
        }
      });
    }

    colors.add('#DADBE8');
    colors.add('#FFFFFF');
    colors.add('#000000');
    const list = Array.from(colors);
    return Array.isArray(bookColors) ? list : list.slice(0, 12);
  }, [colorsOnPage, showColorsOnPage, bookColors]);

  useEffect(() => {
    if (isDraggingColorRef.current) return;
    if (color && normalizeColorForMatch(color) !== normalizeColorForMatch(lastGeneratedColor.current)) {
      if (color.includes("gradient") && !disableGradient) {
        setMode("gradient");
        const parsed = parseGradient(color);
        if (parsed) {
          setGradientType(parsed.type);
          if (parsed.stops) setGradientStops(parsed.stops);
          setGradientAngle(parsed.angle);
          setGradientRadius(parsed.radius);
        }
      } else if (color !== "transparent") {
        setMode("solid");
        const nextHsv = hexToHsv(color);
        hsvRef.current = nextHsv;
        setHsv(nextHsv);
      }
    }
  }, [color, disableGradient]);

  useEffect(() => {
    if (editingStopIndex !== null && gradientStops[editingStopIndex]) {
      const stopColor = gradientStops[editingStopIndex].color;
      if (stopColor && stopColor !== 'none' && stopColor !== 'transparent') {
        setHsv(hexToHsv(stopColor));
      }
    }
  }, [editingStopIndex]);

  const updateGradient = useCallback((type, stops, angle, radius, isDragging = false) => {
    const gradientStr = generateGradientString(type, stops, angle, radius);
    lastGeneratedColor.current = gradientStr;
    onChange(gradientStr, isDragging);
  }, [onChange]);

  const handleSaturationChange = useCallback((e, container, isDragging = false) => {
    if (!container) return;
    const { width, height, left, top } = container.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const x = Math.min(Math.max((e.clientX - left) / width, 0), 1);
    const y = Math.min(Math.max((e.clientY - top) / height, 0), 1);
    const newHsv = { ...hsvRef.current, s: x * 100, v: (1 - y) * 100 };
    hsvRef.current = newHsv;
    setHsv(newHsv);
    const newColor = hsvToHex(newHsv);
    if (editingStopIndex !== null) {
      const newStops = [...gradientStops];
      newStops[editingStopIndex] = { ...newStops[editingStopIndex], color: newColor };
      setGradientStops(newStops);
      updateGradient(gradientType, newStops, gradientAngle, gradientRadius, isDragging);
    } else {
      lastGeneratedColor.current = newColor;
      onChange(newColor, isDragging);
    }
  }, [onChange, editingStopIndex, gradientStops, gradientType, gradientAngle, gradientRadius, updateGradient]);

  const handleHueChange = useCallback((e, container, isDragging = false) => {
    if (!container) return;
    const { height, top } = container.getBoundingClientRect();
    if (height <= 0) return;
    const y = Math.min(Math.max((e.clientY - top) / height, 0), 1);
    const newHsv = { ...hsvRef.current, h: Math.min(y * 360, 359.99) };
    hsvRef.current = newHsv;
    setHsv(newHsv);
    const newColor = hsvToHex(newHsv);
    if (editingStopIndex !== null) {
      const newStops = [...gradientStops];
      newStops[editingStopIndex] = { ...newStops[editingStopIndex], color: newColor };
      setGradientStops(newStops);
      updateGradient(gradientType, newStops, gradientAngle, gradientRadius, isDragging);
    } else {
      lastGeneratedColor.current = newColor;
      onChange(newColor, isDragging);
    }
  }, [onChange, editingStopIndex, gradientStops, gradientType, gradientAngle, gradientRadius, updateGradient]);

  const satDrag = useColorDrag(handleSaturationChange, isDraggingColorRef);
  const hueDrag = useColorDrag(handleHueChange, isDraggingColorRef);
  const hexInputRef = useRef(null);
  const nativeColorRef = useRef(null);
  const [localOpacityInput, setLocalOpacityInput] = useState(null);

  const displayOpacity = Math.round(opacity !== undefined && opacity !== null ? opacity : 100);
  const hueColor = hsvToHex({ h: hsv.h, s: 100, v: 100 });

  const updateGradientStop = (index, updates, isDragging = false) => {
    const newStops = [...gradientStops];
    if (updates) {
      newStops[index] = { ...newStops[index], ...updates };
    }
    setGradientStops(newStops);
    updateGradient(gradientType, newStops, gradientAngle, gradientRadius, isDragging);
  };

  const combinedStyle = {
    ...style,
    transform: dragPosition.x !== 0 || dragPosition.y !== 0
      ? `${(style?.transform && style.transform !== 'none') ? style.transform : ''} translate(${dragPosition.x}px, ${dragPosition.y}px)`
      : style?.transform,
    ...(isPopupDragging ? { transition: 'none' } : {})
  };

  const customPickerProps = {
    satDrag,
    hueDrag,
    hueColor,
    hsv,
    setHsv,
    color: editingStopIndex !== null ? gradientStops[editingStopIndex].color : color,
    opacity: Math.round(editingStopIndex !== null ? (gradientStops[editingStopIndex].opacity ?? 100) : displayOpacity),
    onChange: (val) => {
      if (editingStopIndex !== null) {
        updateGradientStop(editingStopIndex, { color: val });
      } else {
        onChange(val);
      }
    },
    onOpacityChange: (op) => {
      if (editingStopIndex !== null) {
        updateGradientStop(editingStopIndex, { opacity: op });
      } else if (onOpacityChange) {
        onOpacityChange(op);
      }
    },
    hexInputRef,
    nativeColorRef,
  };

  return (
    <div
      ref={containerRef}
      className={`${hidePalette ? 'w-[18vw] p-[1vw]' : 'w-[19vw] p-[1.2vw]'} rounded-[0.8vw] bg-white shadow-[0_1vw_3vw_-0.5vw_rgba(0,0,0,0.2)] border border-gray-200 animate-in fade-in zoom-in-95 duration-200 select-none font-sans pointer-events-auto color-picker-container cursor-move ${className || ""}`}
      style={combinedStyle}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={handlePopupPointerDown}
      {...props}
    >
      {hidePalette ? (
        <CustomColorPicker
          isStandalone={true}
          title="Color Picker"
          onClose={onClose}
          {...customPickerProps}
        />
      ) : (
        <>
          <ColorPalettePanel
            disableGradient={disableGradient}
            disableSolid={disableSolid}
            mode={mode}
            setMode={setMode}
            hsv={hsv}
            onChange={onChange}
            onOpacityChange={onOpacityChange}
            onClose={onClose}
            displayColors={displayColors}
            bookColors={bookColors}
            normalizedColor={normalizedColor}
            color={color}
            displayOpacity={displayOpacity}
            setView={setView}
            solidColorFallbackRef={solidColorFallbackRef}
            activeSolidPalette={activeSolidPalette}
            gradientType={gradientType}
            setGradientType={setGradientType}
            gradientStops={gradientStops}
            setGradientStops={setGradientStops}
            gradientAngle={gradientAngle}
            setGradientAngle={setGradientAngle}
            gradientRadius={gradientRadius}
            setGradientRadius={setGradientRadius}
            updateGradient={updateGradient}
            updateGradientStop={updateGradientStop}
            ignoreClickRef={ignoreClickRef}
            editingStopIndex={editingStopIndex}
            setEditingStopIndex={setEditingStopIndex}
            activeGradientPresets={activeGradientPresets}
          />

          {view === "custom" && (
            <div
              className="absolute top-[3vw] left-[calc(100%-4.5vw)] w-[18vw] p-[1vw] bg-white border border-gray-200 rounded-[0.8vw] shadow-[0_1vw_3vw_-0.5vw_rgba(0,0,0,0.25)] animate-in fade-in slide-in-from-left-2 z-[9999] cursor-move"
              style={{
                transform: `translate(${customDragPosition.x}px, ${customDragPosition.y}px)`,
                ...(isCustomPopupDragging || isPopupDragging ? { transition: 'none' } : {})
              }}
              onPointerDown={handleCustomPopupPointerDown}
            >
              <CustomColorPicker
                isStandalone={false}
                title={editingStopIndex !== null ? `Edit Stop ${editingStopIndex + 1}` : 'Back to Palette'}
                onBack={() => {
                  setView("palette");
                  setEditingStopIndex(null);
                }}
                onClose={() => {
                  setView("palette");
                  setEditingStopIndex(null);
                }}
                {...customPickerProps}
              />
            </div>
          )}
        </>
      )}
      <style>{`
        input[type="range"].custom-range-slider-color { -webkit-appearance: none; width: 100%; background: transparent; }
        input[type="range"].custom-range-slider-color::-webkit-slider-runnable-track { height: 0.2vw; border-radius: 0.1vw; background: inherit; }
        input[type="range"].custom-range-slider-color::-webkit-slider-thumb { -webkit-appearance: none !important; height: 1vw !important; width: 1vw !important; border-radius: 50% !important; background: #4D47FF !important; border: 0.02vw solid #ffffff !important; box-shadow: 0 0.15vw 0.5vw rgba(77,71,255,0.4) !important; margin-top: -0.4vw !important; cursor: pointer !important; transition: box-shadow 0.15s ease !important; }
        input[type="range"].custom-range-slider-color::-webkit-slider-thumb:hover { box-shadow: 0 0.15vw 0.75vw rgba(77,71,255,0.6) !important; }

        input[type="range"].custom-angle-slider { -webkit-appearance: none; width: 100%; background: transparent; }
        input[type="range"].custom-angle-slider::-webkit-slider-runnable-track { height: 0.2vw; border-radius: 0.1vw; background: #E2E8F0; border: none; }
        input[type="range"].custom-angle-slider::-webkit-slider-thumb { -webkit-appearance: none !important; height: 0.9vw !important; width: 0.9vw !important; border-radius: 50% !important; background: #5d5efc !important; cursor: pointer !important; margin-top: -0.35vw !important; border: none !important; box-shadow: 0 0.1vw 0.3vw rgba(0,0,0,0.2); }

        .no-spin::-webkit-inner-spin-button, .no-spin::-webkit-outer-spin-button,
        input[type="number"]::-webkit-inner-spin-button, input[type="number"]::-webkit-outer-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        input[type="number"] {
          -moz-appearance: textfield;
        }
      `}</style>
    </div>
  );
}
