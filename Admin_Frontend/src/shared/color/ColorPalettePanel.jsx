import React, { useRef } from "react";
import { Icon } from "@iconify/react";
import { ArrowLeftRight, X } from "lucide-react";
import { PremiumDropdown, HexColorInput } from '@shared/ui';
import { createScreenEyeDropper, canPickScreenColor } from '../../editor/utils/screenColorPicker';
import { ScrubPercentInput } from '../../editor/components/PageEditor/properties/controls/propertiesShared';
import { hsvToHex, normalizeColorForMatch } from './utils/colorConversion';
import { generateGradientString, getColorAtOffset } from './utils/gradientUtils';

export default function ColorPalettePanel({
  disableGradient,
  disableSolid,
  mode,
  setMode,
  hsv,
  onChange,
  onOpacityChange,
  onClose,
  displayColors,
  bookColors,
  normalizedColor,
  color,
  displayOpacity,
  setView,
  solidColorFallbackRef,
  activeSolidPalette,
  gradientType,
  setGradientType,
  gradientStops,
  setGradientStops,
  gradientAngle,
  setGradientAngle,
  gradientRadius,
  setGradientRadius,
  updateGradient,
  updateGradientStop,
  ignoreClickRef,
  editingStopIndex,
  setEditingStopIndex,
  activeGradientPresets,
}) {
  const gradientBarRef = useRef(null);

  const resetGradient = () => {
    const newStops = [
      { color: '#63D0CD', offset: 0, opacity: 100 },
      { color: '#4B3EFE', offset: 100, opacity: 100 }
    ];
    setGradientStops(newStops);
    setGradientType('Linear');
    setGradientAngle(0);
    setGradientRadius(100);
    updateGradient('Linear', newStops, 0, 100);
  };

  const reverseGradient = () => {
    const newStops = [...gradientStops].map(s => ({ ...s, offset: 100 - s.offset })).sort((a, b) => a.offset - b.offset);
    setGradientStops(newStops);
    updateGradient(gradientType, newStops, gradientAngle, gradientRadius);
  };

  const addGradientStop = (e) => {
    let offset = 50;
    if (e && e.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0) {
        const x = e.clientX - rect.left;
        offset = Math.min(100, Math.max(0, Math.round((x / rect.width) * 100)));
      }
    } else if (gradientStops.length >= 2) {
      const sorted = [...gradientStops].sort((a, b) => a.offset - b.offset);
      let maxGap = -1;
      for (let i = 0; i < sorted.length - 1; i++) {
        const gap = sorted[i + 1].offset - sorted[i].offset;
        if (gap > maxGap) {
          maxGap = gap;
          offset = Math.round((sorted[i].offset + sorted[i + 1].offset) / 2);
        }
      }
    }
    const col = getColorAtOffset(offset, gradientStops);
    const newStop = { color: col, offset, opacity: 100 };
    const newStops = [...gradientStops, newStop].sort((a, b) => a.offset - b.offset);
    setGradientStops(newStops);
    updateGradient(gradientType, newStops, gradientAngle, gradientRadius);
  };

  const handleGradientBarClick = (e) => {
    if (ignoreClickRef?.current) {
      ignoreClickRef.current = false;
      return;
    }
    addGradientStop(e);
  };

  const handleGradientThumbPointerDown = (e, idx) => {
    e.stopPropagation();
    e.preventDefault();
    const bar = gradientBarRef.current;
    if (!bar) return;

    const startX = e.clientX;
    let moved = false;

    const handlePointerMove = (moveEvent) => {
      if (Math.abs(moveEvent.clientX - startX) > 3) {
        moved = true;
        if (ignoreClickRef) ignoreClickRef.current = true;
      }
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const offset = Math.min(100, Math.max(0, Math.round(((moveEvent.clientX - rect.left) / rect.width) * 100)));
      updateGradientStop(idx, { offset }, true);
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      if (moved) {
        setTimeout(() => {
          if (ignoreClickRef) ignoreClickRef.current = false;
        }, 50);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const removeGradientStop = (index) => {
    if (gradientStops.length <= 2) return;
    const newStops = gradientStops.filter((_, i) => i !== index);
    setGradientStops(newStops);
    updateGradient(gradientType, newStops, gradientAngle, gradientRadius);
  };
  return (
    <div className="relative flex flex-col">
      <div className="flex flex-col gap-[0.8vw] flex-1">
        {/* Header Controls */}
        <div className="flex items-center justify-between gap-[0.4vw] w-full mb-[0.5vw]">
          {!disableGradient && !disableSolid ? (
            <PremiumDropdown
              options={['Solid', 'Gradient']}
              value={mode.charAt(0).toUpperCase() + mode.slice(1)}
              onChange={(m) => {
                const newMode = m.toLowerCase();
                setMode(newMode);
                if (newMode === 'solid') {
                  onChange(hsvToHex(hsv));
                } else {
                  updateGradient(gradientType, gradientStops, gradientAngle, gradientRadius);
                }
              }}
              width="6.6vw"
              align="left"
            />
          ) : (
            <div className="text-[0.85vw] font-semibold text-gray-900 px-1 w-[6.6vw]">
              {disableSolid ? 'Gradient' : 'Solid'}
            </div>
          )}

          {mode === 'gradient' && (
            <PremiumDropdown
              options={['Linear', 'Radial', 'Angular', 'Diamond']}
              value={gradientType}
              onChange={(t) => {
                setGradientType(t);
                updateGradient(t, gradientStops, gradientAngle, gradientRadius);
              }}
              width="6.4vw"
              align="right"
            />
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-[0.1vw] rounded-[0.5vw] transition-all text-gray-400 hover:bg-gray-100 cursor-pointer"
            >
              <X size="1.2vw" />
            </button>
          )}
        </div>

        {mode === 'solid' ? (
          <div className="flex flex-col gap-[1.5vw]">
            {/* Colors on this book / page */}
            {displayColors && displayColors.length > 0 && (
              <div className="mb-[0.5vw]">
                <div className="flex items-center gap-[1vw] mb-[1.25vw]">
                  <span className="text-[0.85vw] font-semibold text-gray-900 whitespace-nowrap">
                    {Array.isArray(bookColors) ? 'Colors on this book' : 'Colors on this page'}
                  </span>
                  <div className="h-[0.0925vw] bg-gray-200 flex-1"></div>
                </div>
                <div className={`grid grid-cols-6 gap-[0.6vw] p-[0.15vw] ${displayColors.length > 18 ? 'max-h-[8.2vw] overflow-y-auto custom-scrollbar pr-[0.25vw]' : ''}`}>
                  {displayColors.map((c, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onChange(c)}
                      className={`aspect-square rounded-[0.5vw] border transition-all hover:scale-110 cursor-pointer ${normalizedColor && normalizedColor === normalizeColorForMatch(c) ? 'border-[#5d5efc] border-2 shadow-sm scale-110' : 'border-gray-100'}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="mb-[0.5vw]">
              <div className="flex items-center gap-[1vw] mb-[1.25vw]">
                <span className="text-[0.85vw] font-semibold text-gray-900 whitespace-nowrap">Pick Colors From Palette</span>
                <div className="h-[0.0925vw] bg-gray-200 flex-1"></div>
              </div>

              <div className="flex flex-col gap-[0.6vw]">
                <div className="flex items-center justify-between gap-[1vw]">
                  <span className="text-[0.75vw] font-semibold text-gray-700 whitespace-nowrap flex-shrink-0">Fill :</span>
                  <div className="flex-1 flex gap-[0.5vw] items-center min-w-0">
                    <div
                      className="w-[2vw] h-[2vw] border border-gray-300 rounded-[0.45vw] shadow-2xs cursor-pointer hover:border-[#4D47FF] transition-colors overflow-hidden relative flex-shrink-0"
                      onClick={() => setView("custom")}
                    >
                      {(!color || color === 'none' || color === 'transparent' || color === '#') ? (
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[140%] h-[1.5px] bg-red-500 rotate-45"></div>
                      ) : (
                        <div className="absolute inset-0" style={{ background: color, opacity: displayOpacity / 100 }} />
                      )}
                    </div>
                    <div className="flex-1 h-[2vw] border border-gray-300 rounded-[0.45vw] shadow-2xs flex items-center px-[0.6vw] justify-between bg-white hover:border-gray-400 focus-within:border-[#4D47FF] transition-colors min-w-0">
                      <HexColorInput
                        allowEmpty
                        type="text"
                        value={(!normalizedColor || normalizedColor === 'none') ? 'NONE' : (normalizedColor.startsWith('#') ? normalizedColor.toUpperCase() : color.toUpperCase())}
                        onChange={(e) => onChange(e.target.value)}
                        className="flex-1 min-w-0 text-[0.78vw] font-medium text-gray-800 bg-transparent outline-none tracking-wide"
                      />
                      <ScrubPercentInput
                        value={displayOpacity}
                        onChange={(clamped) => { if (onOpacityChange) onOpacityChange(clamped); }}
                        className="flex items-center gap-[0.1vw] select-none px-[0.15vw] flex-shrink-0"
                        textClassName="text-[0.75vw] font-semibold text-gray-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (canPickScreenColor()) {
                          const eyeDropper = createScreenEyeDropper();
                          try {
                            const result = await eyeDropper.open();
                            onChange(result.sRGBHex);
                          } catch (e) { }
                        } else {
                          if (solidColorFallbackRef.current) solidColorFallbackRef.current.click();
                        }
                      }}
                      className="w-[2vw] h-[2vw] border border-gray-300 rounded-[0.45vw] flex items-center justify-center bg-white shadow-2xs hover:border-gray-400 hover:bg-gray-50 transition-colors flex-shrink-0 cursor-pointer"
                    >
                      <Icon icon="lucide:pipette" className="w-[0.95vw] h-[0.95vw] text-gray-600 hover:text-black" />
                    </button>
                    <input
                      type="color"
                      ref={solidColorFallbackRef}
                      className="hidden"
                      onChange={(e) => {
                        onChange(e.target.value);
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mb-[0.5vw]">
              <div className="flex items-center gap-[1vw] mb-[1.25vw]">
                <span className="text-[0.85vw] font-semibold text-gray-900 whitespace-nowrap">Solid Colors</span>
                <div className="h-[0.0925vw] bg-gray-200 flex-1"></div>
              </div>

              <div className="grid grid-cols-6 gap-[0.6vw]">
                <button
                  type="button"
                  onClick={() => onChange('none')}
                  className={`aspect-square rounded-[0.5vw] border transition-all hover:scale-110 relative overflow-hidden cursor-pointer ${normalizedColor === 'none' ? 'border-[#5d5efc] border-2 shadow-sm scale-110' : 'border-gray-100'}`}
                >
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[140%] h-[1.5px] bg-red-500 rotate-45"></div>
                </button>
                {activeSolidPalette.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onChange(c)}
                    className={`aspect-square rounded-[0.5vw] border transition-all hover:scale-110 cursor-pointer ${normalizedColor && normalizedColor === normalizeColorForMatch(c) ? 'border-[#5d5efc] border-2 shadow-sm scale-110' : 'border-gray-100'}`}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-[0.75vw]">
            <div>
              <div className="flex items-center gap-[0.6vw] mb-[0.9vw] mt-[-0.2vw]">
                <span className="text-[0.82vw] font-semibold text-gray-900 whitespace-nowrap">Customize your Color</span>
                <div className="h-[0.0925vw] bg-gray-200 flex-1"></div>
                <div className="flex gap-[0.35vw]">
                  <button type="button" onClick={resetGradient} className="w-[1.9vw] h-[1.9vw] flex items-center justify-center bg-white border border-gray-200 rounded-[0.45vw] hover:bg-gray-50 transition-colors cursor-pointer" title="Reset">
                    <Icon icon="ix:reset" width="0.95vw" height="0.95vw" className="text-gray-600" />
                  </button>
                  <button type="button" onClick={reverseGradient} className="w-[1.9vw] h-[1.9vw] flex items-center justify-center bg-white border border-gray-200 rounded-[0.45vw] hover:bg-gray-50 transition-colors cursor-pointer" title="Reverse">
                    <ArrowLeftRight size="0.95vw" className="text-gray-600" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-[0.9vw] mb-[0.9vw]">
                <div
                  className="relative w-[3vw] h-[3vw] shadow-md border border-gray-200 flex-shrink-0"
                  style={{
                    borderRadius: gradientType === 'Radial' ? '50%' : '0.5vw',
                    background: generateGradientString(gradientType, gradientStops, gradientAngle, gradientRadius)
                  }}
                />

                <div className="flex-1 flex flex-col justify-center">
                  <div className="flex items-center justify-between mb-[0.4vw]">
                    <span className="text-[0.75vw] font-medium text-gray-600">Gradient Stops</span>
                    <button
                      type="button"
                      onClick={() => addGradientStop()}
                      className="text-[0.72vw] font-semibold text-[#5d5efc] hover:underline cursor-pointer"
                    >
                      + Add Stop
                    </button>
                  </div>

                  {/* Gradient Track Bar */}
                  <div
                    ref={gradientBarRef}
                    onClick={handleGradientBarClick}
                    className="relative w-full h-[1vw] rounded-[0.35vw] cursor-pointer shadow-inner border border-gray-200"
                    style={{
                      background: `linear-gradient(to right, ${[...gradientStops].sort((a, b) => a.offset - b.offset).map(s => `${s.color === 'none' ? 'transparent' : s.color} ${s.offset}%`).join(', ')})`
                    }}
                  >
                    {gradientStops.map((stop, idx) => (
                      <div
                        key={idx}
                        className={`absolute top-1/2 -translate-y-1/2 -ml-[0.45vw] w-[0.9vw] h-[0.9vw] rounded-full border-2 cursor-grab active:cursor-grabbing shadow-md transition-transform ${editingStopIndex === idx ? 'border-[#4D47FF] scale-125 z-10' : 'border-white'}`}
                        style={{
                          left: `${stop.offset}%`,
                          backgroundColor: stop.color === 'none' ? 'transparent' : stop.color
                        }}
                        onPointerDown={(e) => handleGradientThumbPointerDown(e, idx)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingStopIndex(idx);
                          setView("custom");
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Gradient Stops Header */}
              <div className="flex items-center gap-[0.45vw] px-[0.45vw] mb-[0.25vw] text-[0.62vw] font-semibold uppercase text-gray-400">
                <span className="flex-1">Color</span>
                <span className="w-[3.1vw] text-center">Stop</span>
                <span className="w-[3.1vw] text-center">Opacity</span>
                {gradientStops.length > 2 && <span className="w-[1.15vw]" />}
              </div>

              {/* Gradient Stops List */}
              <div className="space-y-[0.4vw] max-h-[6.5vw] overflow-y-auto custom-scrollbar pr-[0.3vw] mb-[0.8vw]">
                {gradientStops.map((stop, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-[0.45vw] px-[0.45vw] py-[0.3vw] rounded-[0.4vw] border transition-colors ${editingStopIndex === idx ? 'border-[#4D47FF] bg-[#4D47FF]/5' : 'border-gray-200 bg-white'}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStopIndex(idx);
                        setView("custom");
                      }}
                      className="w-[1.4vw] h-[1.4vw] rounded-[0.3vw] border border-gray-300 flex-shrink-0 cursor-pointer relative overflow-hidden"
                      style={{ background: stop.color === 'none' ? '#ffffff' : stop.color }}
                      title={`Edit Stop ${idx + 1} Color`}
                    >
                      {stop.color === 'none' && (
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[140%] h-[1.5px] bg-red-500 rotate-45" />
                      )}
                    </button>
                    <HexColorInput
                      allowEmpty
                      type="text"
                      value={!stop.color || stop.color === 'none' ? 'NONE' : stop.color.toUpperCase()}
                      onChange={(e) => {
                        let val = e.target.value.trim();
                        if (val.toUpperCase() === 'NONE' || val === '') {
                          updateGradientStop(idx, { color: 'none' });
                        } else {
                          if (!val.startsWith('#')) val = '#' + val;
                          updateGradientStop(idx, { color: val });
                        }
                      }}
                      className="flex-1 min-w-0 text-[0.72vw] font-medium text-gray-800 bg-transparent outline-none uppercase"
                      maxLength={7}
                    />
                    <ScrubPercentInput
                      value={Math.round(stop.offset ?? 0)}
                      onChange={(clamped) => updateGradientStop(idx, { offset: clamped })}
                      title="Click to edit or drag % to adjust stop position"
                      className="flex items-center justify-end w-[3.1vw] select-none flex-shrink-0 bg-gray-50/80 border-gray-200/80"
                      textClassName="text-[0.7vw] font-medium text-gray-700"
                    />
                    <ScrubPercentInput
                      value={Math.round(stop.opacity ?? 100)}
                      onChange={(clamped) => updateGradientStop(idx, { opacity: clamped })}
                      title="Click to edit or drag % to adjust stop opacity"
                      className="flex items-center justify-end w-[3.1vw] select-none flex-shrink-0 bg-gray-50/80 border-gray-200/80"
                      textClassName="text-[0.7vw] font-medium text-gray-700"
                    />
                    {gradientStops.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (editingStopIndex === idx) setEditingStopIndex(null);
                          else if (editingStopIndex > idx) setEditingStopIndex(editingStopIndex - 1);
                          removeGradientStop(idx);
                        }}
                        className="p-[0.15vw] text-gray-400 hover:text-red-500 rounded cursor-pointer flex-shrink-0"
                        title="Remove stop"
                      >
                        <X size="0.85vw" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Gradient Controls (Angle/Radius) */}
              <div className="space-y-[0.7vw]">
                {(gradientType === 'Linear' || gradientType === 'Angular') ? (
                  <div className="flex items-center gap-[0.8vw]">
                    <span className="text-[0.75vw] font-medium text-gray-700 w-[3.6vw]">Angle :</span>
                    <div className="flex-1 flex items-center gap-[0.6vw]">
                      <input
                        type="range"
                        min="0"
                        max="360"
                        value={gradientAngle}
                        onChange={(e) => {
                          const a = parseInt(e.target.value, 10);
                          setGradientAngle(a);
                          updateGradient(gradientType, gradientStops, a, gradientRadius);
                        }}
                        className="flex-1 cursor-pointer custom-range-slider-color"
                        style={{ backgroundImage: `linear-gradient(to right, #4D47FF 0%, #4D47FF ${(gradientAngle / 360) * 100}%, #E2E8F0 ${(gradientAngle / 360) * 100}%, #E2E8F0 100%)` }}
                      />
                      <div className="flex items-center justify-end w-[3.3vw] px-[0.35vw] py-[0.18vw] bg-gray-50/80 border border-gray-200/80 rounded-[0.35vw] focus-within:border-[#4D47FF] flex-shrink-0">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={gradientAngle}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, '');
                            const parsed = digits === '' ? 0 : Math.min(360, parseInt(digits, 10));
                            setGradientAngle(parsed);
                            updateGradient(gradientType, gradientStops, parsed, gradientRadius);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              const step = e.shiftKey ? 10 : 1;
                              const next = Math.max(0, Math.min(360, gradientAngle + (e.key === 'ArrowUp' ? step : -step)));
                              setGradientAngle(next);
                              updateGradient(gradientType, gradientStops, next, gradientRadius);
                            } else if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            }
                          }}
                          aria-label="Gradient angle"
                          className="w-full min-w-0 text-[0.75vw] font-semibold text-gray-700 bg-transparent outline-none text-right"
                        />
                        <span className="text-[0.75vw] font-semibold text-gray-500 ml-[0.08vw] select-none">°</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-[0.8vw]">
                    <span className="text-[0.75vw] font-medium text-gray-700 w-[3.6vw]">Radius :</span>
                    <div className="flex-1 flex items-center gap-[0.6vw]">
                      <input
                        type="range"
                        min="10"
                        max="200"
                        value={gradientRadius}
                        onChange={(e) => {
                          const r = parseInt(e.target.value, 10);
                          setGradientRadius(r);
                          updateGradient(gradientType, gradientStops, gradientAngle, r);
                        }}
                        className="flex-1 cursor-pointer custom-range-slider-color"
                        style={{ backgroundImage: `linear-gradient(to right, #4D47FF 0%, #4D47FF ${((gradientRadius - 10) / 190) * 100}%, #E2E8F0 ${((gradientRadius - 10) / 190) * 100}%, #E2E8F0 100%)` }}
                      />
                      <span className="text-[0.75vw] font-semibold text-gray-600 w-[2.5vw] text-right">{gradientRadius}%</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Gradient Presets */}
            <div className="pt-[0.5vw]">
              <div className="flex items-center gap-[1vw] mb-[0.8vw]">
                <span className="text-[0.85vw] font-semibold text-gray-900 whitespace-nowrap">Gradient Presets</span>
                <div className="h-[0.0925vw] bg-gray-200 flex-1"></div>
              </div>

              <div className="grid grid-cols-6 gap-[0.6vw]">
                {activeGradientPresets.map((colors, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      const newStops = colors.map((col, idx) => ({
                        color: col,
                        offset: Math.round((idx / (colors.length - 1)) * 100),
                        opacity: 100
                      }));
                      setGradientStops(newStops);
                      updateGradient(gradientType, newStops, gradientAngle, gradientRadius);
                    }}
                    className="aspect-square rounded-[0.5vw] border border-gray-100 shadow-sm transition-all hover:scale-110"
                    style={{ background: `linear-gradient(to bottom right, ${colors.join(', ')})` }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
