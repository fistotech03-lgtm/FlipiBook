import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@iconify/react";
import { Lock, Unlock } from "lucide-react";
import {
  ElementToggle,
  ElementSlider,
} from "../../../PageEditor/LeftActionMenu/Elements/properties/ElementUIControls";
import { handleScrubHelper } from "../../../PageEditor/utils/scrubValue";

export const SCRUB_HOVER_CURSOR = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 15L21 12L18 9M6 9L3 12L6 15M4 12H20" stroke="white" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 15L21 12L18 9M6 9L3 12L6 15M4 12H20" stroke="black" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
)}") 12 12, ew-resize`;

export function SliderRow({ label, value = 50, onChange }) {
  const numVal = Math.round(Number(value) || 0);

  const handleLabelPointerDown = (e) => {
    handleScrubHelper(
      e,
      numVal,
      (next) => onChange && onChange(Math.max(0, Math.min(100, Math.round(next)))),
      5,
      { step: 1, precision: 0 }
    );
  };

  return (
    <div className="flex items-center justify-between gap-[0.65vw] py-[0.25vw]">
      <div
        onPointerDown={handleLabelPointerDown}
        style={{ cursor: SCRUB_HOVER_CURSOR }}
        className="flex items-center gap-[0.2vw] w-[5.5vw] shrink-0 select-none"
        title="Drag left or right to scrub"
      >
        <span className="text-[0.78vw] font-semibold text-gray-700">{label} :</span>
      </div>

      <div className="flex-1 relative flex items-center">
        <ElementSlider
          min={0}
          max={100}
          step={1}
          value={numVal}
          onChange={(v) => onChange && onChange(Math.round(v))}
        />
      </div>

      <div className="w-[3.1vw] h-[1.75vw] flex items-center justify-center bg-white border border-gray-200 rounded-[0.4vw] shadow-2xs shrink-0 px-[0.2vw]">
        <span className="text-[0.76vw] font-semibold text-gray-700">
          {numVal}
        </span>
        <span className="text-[0.66vw] text-gray-400 font-semibold ml-[0.1vw]">%</span>
      </div>
    </div>
  );
}

export function AxisInput({ axis, value = 0, onChange, step = 0.1, min, max, className = "" }) {
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);
  const [textVal, setTextVal] = useState(() => {
    const num = Number(value) || 0;
    return String(Math.round(num * 100) / 100);
  });

  // Sync external changes when not actively typing
  useEffect(() => {
    if (!isFocused) {
      const num = Number(value) || 0;
      setTextVal(String(Math.round(num * 100) / 100));
    }
  }, [value, isFocused]);

  const handleChange = (e) => {
    const val = e.target.value;
    setTextVal(val);
    if (val === "" || val === "-" || val === "." || val === "-.") return;
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && isFinite(parsed)) {
      onChange && onChange(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    let parsed = parseFloat(textVal);
    if (isNaN(parsed) || !isFinite(parsed)) {
      parsed = Number(value) || 0;
    }
    if (min !== undefined) parsed = Math.max(min, parsed);
    if (max !== undefined) parsed = Math.min(max, parsed);
    const formatted = String(Math.round(parsed * 100) / 100);
    setTextVal(formatted);
    onChange && onChange(parsed);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.target.blur();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const current = parseFloat(textVal) || 0;
      const inc = e.shiftKey ? (step * 10) : step;
      let nextVal = Math.round((current + inc) * 100) / 100;
      if (max !== undefined) nextVal = Math.min(max, nextVal);
      setTextVal(String(nextVal));
      onChange && onChange(nextVal);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const current = parseFloat(textVal) || 0;
      const dec = e.shiftKey ? (step * 10) : step;
      let nextVal = Math.round((current - dec) * 100) / 100;
      if (min !== undefined) nextVal = Math.max(min, nextVal);
      setTextVal(String(nextVal));
      onChange && onChange(nextVal);
    }
  };

  // Mouse drag-scrub on axis container (label or value input) using PageEditor's virtual scrub cursor
  const clampAxisVal = (val) => {
    let nextVal = Math.round(val * 100) / 100;
    if (min !== undefined) nextVal = Math.max(min, nextVal);
    if (max !== undefined) nextVal = Math.min(max, nextVal);
    return nextVal;
  };

  const triggerScrub = (e, initialVal) => {
    const scrubStep = step || 0.1;
    handleScrubHelper(
      e,
      initialVal,
      (rawNext) => {
        const nextVal = clampAxisVal(rawNext);
        setTextVal(String(nextVal));
        onChange && onChange(nextVal);
      },
      5,
      { step: scrubStep, precision: 2 }
    );
  };

  const handleLabelPointerDown = (e) => {
    const currentNum = parseFloat(textVal) || Number(value) || 0;
    triggerScrub(e, currentNum);
  };

  return (
    <div
      className={`flex items-center h-[1.85vw] bg-[#F1F3F5] rounded-[0.35vw] px-[0.5vw] transition-colors min-w-0 ${
        isFocused ? "" : "hover:bg-[#eaecee]"
      } ${className}`}
    >
      <span
        onPointerDown={handleLabelPointerDown}
        style={{ cursor: SCRUB_HOVER_CURSOR }}
        title="Drag horizontally to scrub value"
        className="text-[0.76vw] font-semibold text-gray-800 hover:text-[#ea543a] w-[0.9vw] text-center select-none shrink-0"
      >
        {axis}
      </span>
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={textVal}
        onFocus={() => setIsFocused(true)}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className="w-full text-right text-[0.78vw] font-medium text-gray-700 bg-transparent outline-none pl-[0.15vw] pr-[0.1vw] min-w-0 cursor-text"
      />
    </div>
  );
}

export function DualAxisInput({
  label,
  xVal = 210,
  yVal = 210,
  onChangeX,
  onChangeY,
  onChangeLinked,
  isLinked = true,
  onToggleLink,
  step = 1,
  min,
  max
}) {
  return (
    <div className="flex items-center justify-between gap-[0.4vw]">
      <span className="text-[0.8vw] font-medium text-gray-800 w-[3.8vw] shrink-0">
        {label} :
      </span>
      <div className="flex-1 flex items-center gap-[0.4vw]">
        <div className="flex-1">
          <AxisInput
            axis="X"
            value={xVal}
            onChange={(v) => {
              if (isLinked) {
                if (onChangeLinked) {
                  onChangeLinked(v);
                } else {
                  onChangeX && onChangeX(v);
                  if (onChangeY) onChangeY(v);
                }
              } else {
                onChangeX && onChangeX(v);
              }
            }}
            step={step}
            min={min}
            max={max}
          />
        </div>
        <button
          type="button"
          onClick={onToggleLink}
          className={`p-[0.2vw] rounded-[0.3vw] transition-colors cursor-pointer shrink-0 ${
            isLinked ? "text-gray-900 bg-gray-200/80 hover:bg-gray-300/80" : "text-gray-400 hover:text-gray-600 hover:bg-gray-200"
          }`}
          title={isLinked ? "Unlock proportions" : "Lock proportions"}
        >
          {isLinked ? (
            <Lock size="0.8vw" className="text-gray-900" />
          ) : (
            <Unlock size="0.8vw" className="text-gray-400 hover:text-gray-600" />
          )}
        </button>
        <div className="flex-1">
          <AxisInput
            axis="Y"
            value={yVal}
            onChange={(v) => {
              if (isLinked) {
                if (onChangeLinked) {
                  onChangeLinked(v);
                } else {
                  onChangeY && onChangeY(v);
                  if (onChangeX) onChangeX(v);
                }
              } else {
                onChangeY && onChangeY(v);
              }
            }}
            step={step}
            min={min}
            max={max}
          />
        </div>
      </div>
    </div>
  );
}

export function ToggleSwitch({ checked = false, onChange, disabled = false, title }) {
  return (
    <ElementToggle
      checked={!!checked}
      disabled={disabled}
      title={title}
      onChange={(nextVal) => !disabled && onChange && onChange(nextVal)}
      activeColor="#ea543a"
      className="shrink-0"
    />
  );
}

export function FloatingColorPicker({ children }) {
  return createPortal(
    <div
      data-threed-color-picker="true"
      className="fixed z-[5000] shadow-2xl rounded-xl animate-in fade-in zoom-in-95 duration-150"
      style={{
        top: "50%",
        right: "22vw",
        transform: "translateY(-50%)",
      }}
    >
      {children}
    </div>,
    document.body
  );
}

