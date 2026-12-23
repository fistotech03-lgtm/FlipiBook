import React from "react";
import { Icon } from "@iconify/react";
import { createScreenEyeDropper, canPickScreenColor } from '../../editor/utils/screenColorPicker';
import { ScrubPercentInput } from '../../editor/components/PageEditor/properties/controls/propertiesShared';
import { hexToHsv, hsvToHex } from './utils/colorConversion';

export default function CustomColorPicker({
  isStandalone = false,
  title,
  onBack,
  onClose,
  satDrag,
  hueDrag,
  hueColor,
  hsv,
  setHsv,
  color,
  opacity,
  onChange,
  onOpacityChange,
  hexInputRef,
  nativeColorRef,
}) {
  return (
    <>
      {/* Custom Picker Header (Back Button or Standalone Title) */}
      <div className="flex items-center justify-between mb-[0.9vw]">
        {isStandalone ? (
          <span className="text-[0.82vw] font-semibold text-gray-800">{title || "Color Picker"}</span>
        ) : (
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-[0.35vw] text-[0.82vw] font-semibold text-gray-700 hover:text-gray-900 transition-colors cursor-pointer"
          >
            <Icon icon="heroicons:chevron-left" className="w-[1.05vw] h-[1.05vw]" />
            <span>{title || "Back to Palette"}</span>
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-[0.3vw] rounded-[0.4vw] text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all cursor-pointer"
          >
            <Icon icon="heroicons:x-mark" width="1.1vw" height="1.1vw" />
          </button>
        )}
      </div>

      {/* Main Area: Saturation / Value Box & Hue Slider */}
      <div className="flex gap-[0.7vw] h-[8.5vw] mb-[1.1vw]">
        {/* Saturation Area */}
        <div
          ref={satDrag.ref}
          onPointerDown={satDrag.onPointerDown}
          className="flex-1 rounded-[0.5vw] relative cursor-crosshair border border-gray-200 shadow-2xs touch-none"
        >
          <div className="absolute inset-0 rounded-[0.5vw] overflow-hidden" style={{ backgroundColor: hueColor }}>
            <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, #fff, transparent)' }}></div>
            <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, #000, transparent)' }}></div>
          </div>
          <div
            className="absolute z-10 w-[0.8vw] h-[0.8vw] border-2 border-white rounded-full shadow-md -ml-[0.4vw] -mt-[0.4vw] pointer-events-none"
            style={{
              left: `${Math.min(Math.max(hsv.s, 0), 100)}%`,
              top: `${Math.min(Math.max(100 - hsv.v, 0), 100)}%`,
              backgroundColor: hsvToHex(hsv)
            }}
          />
        </div>

        {/* Hue Slider */}
        <div
          ref={hueDrag.ref}
          onPointerDown={hueDrag.onPointerDown}
          className="w-[1.2vw] rounded-full relative cursor-pointer border border-gray-200 shadow-2xs touch-none"
          style={{ background: "linear-gradient(to bottom, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)" }}
        >
          <div
            className="absolute z-10 left-1/2 -translate-x-1/2 w-[1.1vw] h-[1.1vw] rounded-full border-2 border-white shadow-md pointer-events-none -mt-[0.55vw]"
            style={{
              top: `${Math.min(Math.max((hsv.h / 360) * 100, 0), 100)}%`,
              backgroundColor: hsvToHex(hsv)
            }}
          />
        </div>
      </div>

      {/* Controls */}
      <div className="space-y-[0.6vw]">
        {/* Code Row */}
        <div className="flex items-center gap-[0.6vw] w-full">
          <span className="w-[3.2vw] text-[0.8vw] font-medium text-gray-800 whitespace-nowrap flex-shrink-0">Code :</span>
          <div className="flex-1 flex items-center gap-[0.4vw] min-w-0">
            <div className="h-[2.1vw] border border-gray-300 rounded-[0.45vw] flex items-center px-[0.6vw] justify-between bg-white hover:border-gray-400 focus-within:border-[#4D47FF] shadow-2xs transition-colors flex-1 min-w-0">
              <div className="flex items-center gap-[0.2vw] min-w-0 flex-1">
                <span className="text-gray-400 text-[0.8vw] font-medium select-none">#</span>
                <input
                  type="text"
                  ref={hexInputRef}
                  value={(() => {
                    const raw = color || "";
                    if (!raw || raw === 'none' || raw === 'transparent' || raw === '#') return "NONE";
                    return raw.replace("#", "").toUpperCase();
                  })()}
                  onChange={(e) => {
                    let val = e.target.value.trim();
                    if (val.toUpperCase() === 'NONE' || val === '' || val === '#') {
                      onChange('none');
                      return;
                    }
                    if (!val.startsWith('#')) val = '#' + val;
                    if (/^#[0-9A-Fa-f]{6}$/.test(val) || /^#[0-9A-Fa-f]{3}$/.test(val)) {
                      setHsv(hexToHsv(val));
                    }
                    onChange(val);
                  }}
                  className="w-full text-[0.8vw] font-medium text-gray-800 outline-none uppercase bg-transparent tracking-wide"
                  maxLength={7}
                />
              </div>
              <ScrubPercentInput
                value={Math.round(opacity)}
                onChange={onOpacityChange}
                className="flex items-center select-none pl-[0.3vw] flex-shrink-0"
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
                    setHsv(hexToHsv(result.sRGBHex));
                    onChange(result.sRGBHex);
                  } catch (e) { }
                } else {
                  nativeColorRef.current?.click();
                }
              }}
              className="w-[2.1vw] h-[2.1vw] border border-gray-300 rounded-[0.45vw] flex items-center justify-center bg-white shadow-2xs hover:border-gray-400 hover:bg-gray-50 transition-colors flex-shrink-0 cursor-pointer"
              title="Pick Color"
            >
              <Icon icon="lucide:pipette" className="w-[1vw] h-[1vw] text-gray-600 hover:text-black" />
            </button>
            <input
              type="color"
              ref={nativeColorRef}
              className="hidden"
              onChange={(e) => {
                const newColor = e.target.value;
                setHsv(hexToHsv(newColor));
                onChange(newColor);
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
