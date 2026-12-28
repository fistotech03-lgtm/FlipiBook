import React, { useState, useEffect, useRef } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { Icon } from '@iconify/react';
import { readElementFrame, readElementAngle } from '../mainEditor/utils/elementFrame';
import { handleScrubHelper } from './FillStrokeProperties';

export const DimensionInput = ({ targetId, targetAttr, value, readOnly, onChange, onEditStart, onEditEnd, className }) => {
  const [localVal, setLocalVal] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [liveVal, setLiveVal] = useState(null);

  useEffect(() => {
    if (!targetId || readOnly) {
      setLiveVal(null);
      return;
    }

    let frameId;
    const poll = () => {
      const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument || document;
      const el = editorDoc.getElementById(targetId);
      if (el && typeof el.getBBox === 'function') {
        try {
          const rawVal = readElementFrame(el)[targetAttr];
          const finalLiveVal = Number(rawVal.toFixed(1)).toString();
          setLiveVal((prev) => (prev !== finalLiveVal ? finalLiveVal : prev));
        } catch { /* ignore */ }
      } else {
        setLiveVal(null);
      }
      frameId = requestAnimationFrame(poll);
    };
    poll();
    return () => cancelAnimationFrame(frameId);
  }, [targetId, targetAttr, readOnly]);

  const displayValue = isEditing ? localVal : (liveVal !== null ? liveVal : value);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.target.blur();
      return;
    }
    const allowedControlKeys = ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (allowedControlKeys.includes(e.key) || e.ctrlKey || e.metaKey) {
      return;
    }
    if (e.key === '-' && (targetAttr === 'x' || targetAttr === 'y')) {
      if (e.target.value.includes('-')) e.preventDefault();
      return;
    }
    if (e.key === '.') {
      if (e.target.value.includes('.')) e.preventDefault();
      return;
    }
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
    }
  };

  const handleChange = (e) => {
    let val = e.target.value;
    if (targetAttr === 'x' || targetAttr === 'y') {
      val = val.replace(/[^0-9.-]/g, '');
    } else {
      val = val.replace(/[^0-9.]/g, '');
    }
    setLocalVal(val);
    if (val !== '' && val !== '-' && !val.endsWith('.') && !isNaN(parseFloat(val))) {
      onChange(val);
    }
  };

  return (
    <input
      className={className}
      value={displayValue}
      readOnly={readOnly}
      disabled={readOnly}
      tabIndex={readOnly ? -1 : 0}
      onFocus={() => {
        if (readOnly) return;
        setIsEditing(true);
        setLocalVal(displayValue);
        onEditStart?.();
      }}
      onBlur={() => {
        if (readOnly) return;
        setIsEditing(false);
        if (!isNaN(parseFloat(localVal)) && localVal !== (liveVal !== null ? liveVal : value).toString()) {
          onChange(localVal);
        }
        onEditEnd?.();
      }}
      onChange={(e) => {
        if (readOnly) return;
        handleChange(e);
      }}
      onKeyDown={(e) => {
        if (readOnly) return;
        handleKeyDown(e);
      }}
    />
  );
};

const TransformProperties = ({
  selectedLayerId,
  selectedElementProps,
  isDimensionDisabled,
  updatePosition,
  updateDimensionWithScale,
  convertValue,
  flipbookDimensions,
  onRotate,
  onFlipH,
  onFlipV,
  onToggleAspectLock
}) => {
  const [isAspectLocked, setIsAspectLocked] = useState(false);
  const [liveRotation, setLiveRotation] = useState(0);
  const [localRotation, setLocalRotation] = useState(0);
  const [isEditingRotation, setIsEditingRotation] = useState(false);
  const [isScrubbingRotate, setIsScrubbingRotate] = useState(false);
  const rotationTypedRef = useRef(false);
  const typingRatioRef = useRef(null); // height / width when W or H got focus, so typing never drifts the ratio

  const handleToggleAspectLock = () => {
    if (isDimensionDisabled) return;
    const next = !isAspectLocked;
    setIsAspectLocked(next);
    const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument || document;
    const el = editorDoc.getElementById(selectedLayerId);
    if (el) {
      if (next) {
        el.setAttribute('data-aspect-locked', 'true');
      } else {
        el.removeAttribute('data-aspect-locked');
      }
    }
    onToggleAspectLock?.(next);
  };

  // Poll live rotation and aspect lock from the selected DOM element
  useEffect(() => {
    if (!selectedLayerId || isDimensionDisabled) {
      setLiveRotation(0);
      setIsAspectLocked(false);
      return;
    }

    let frameId;
    const poll = () => {
      const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument || document;
      const el = editorDoc.getElementById(selectedLayerId);
      if (el) {
        const rot = readElementAngle(el);
        setIsAspectLocked(el.getAttribute('data-aspect-locked') === 'true');
        if (!isEditingRotation && !isScrubbingRotate) {
          setLiveRotation(rot);
        }
      }
      frameId = requestAnimationFrame(poll);
    };
    poll();
    return () => cancelAnimationFrame(frameId);
  }, [selectedLayerId, isDimensionDisabled, isEditingRotation, isScrubbingRotate]);

  const getLiveFrame = () => {
    const editorDoc = document.getElementById('main-flipbook-editor')?.contentDocument || document;
    const frame = readElementFrame(editorDoc.getElementById(selectedLayerId));
    if (frame) return { x: frame.x, y: frame.y, w: frame.width, h: frame.height };
    return {
      x: parseFloat(selectedElementProps?.x) || 0,
      y: parseFloat(selectedElementProps?.y) || 0,
      w: parseFloat(selectedElementProps?.w) || 0,
      h: parseFloat(selectedElementProps?.h) || 0,
    };
  };

  const getLiveRatio = () => {
    const { w, h } = getLiveFrame();
    return w > 0 && h > 0 ? h / w : null;
  };
  const handleSizeEditStart = () => { typingRatioRef.current = getLiveRatio(); };
  const handleSizeEditEnd = () => { typingRatioRef.current = null; };

  // Dimension changes with aspect ratio lock support
  const handleWidthChange = (val, lockedRatio) => {
    const newW = parseFloat(val);
    if (isNaN(newW) || newW <= 0) return;
    const ratio = isAspectLocked ? (lockedRatio || typingRatioRef.current || getLiveRatio()) : null;
    if (ratio) updateDimensionWithScale({ width: newW, height: newW * ratio });
    else updateDimensionWithScale(newW.toString(), 'width');
  };

  const handleHeightChange = (val, lockedRatio) => {
    const newH = parseFloat(val);
    if (isNaN(newH) || newH <= 0) return;
    const ratio = isAspectLocked ? (lockedRatio || typingRatioRef.current || getLiveRatio()) : null;
    if (ratio) updateDimensionWithScale({ width: newH / ratio, height: newH });
    else updateDimensionWithScale(newH.toString(), 'height');
  };

  // Pointer scrub sliders for X, Y, Width, and Height (referencing CornerRadius scrub in Image properties)
  const handleScrubX = (e) => {
    if (isDimensionDisabled || e.target.tagName === 'INPUT') return;
    const { x } = getLiveFrame();
    handleScrubHelper(e, x, (newVal) => {
      const val = Number(parseFloat(newVal).toFixed(1));
      updatePosition(val.toString(), 'x');
    }, 4);
  };

  const handleScrubY = (e) => {
    if (isDimensionDisabled || e.target.tagName === 'INPUT') return;
    const { y } = getLiveFrame();
    handleScrubHelper(e, y, (newVal) => {
      const val = Number(parseFloat(newVal).toFixed(1));
      updatePosition(val.toString(), 'y');
    }, 4);
  };

  const handleScrubW = (e) => {
    if (isDimensionDisabled || e.target.tagName === 'INPUT') return;
    const { w } = getLiveFrame();
    const ratio = getLiveRatio();
    handleScrubHelper(e, w, (newVal) => {
      handleWidthChange(Math.max(1, Number(parseFloat(newVal).toFixed(1))), ratio);
    }, 4);
  };

  const handleScrubH = (e) => {
    if (isDimensionDisabled || e.target.tagName === 'INPUT') return;
    const { h } = getLiveFrame();
    const ratio = getLiveRatio();
    handleScrubHelper(e, h, (newVal) => {
      handleHeightChange(Math.max(1, Number(parseFloat(newVal).toFixed(1))), ratio);
    }, 4);
  };

  // Rotation dispatching
  const applyRotate = (angle, isFinal) => {
    if (onRotate) {
      onRotate(angle, isFinal);
    } else if (typeof window.editorRotate === 'function') {
      window.editorRotate(angle, isFinal);
    } else {
      window.dispatchEvent(new CustomEvent('editor-rotate', { detail: { angle, isFinal } }));
    }
  };

  const handleRotationBlur = () => {
    setIsEditingRotation(false);
    if (!rotationTypedRef.current) return; // only looked at: leave the angle (and history) alone
    rotationTypedRef.current = false;
    let val = parseFloat(localRotation);
    if (isNaN(val)) val = liveRotation || 0;
    const wrappedVal = ((val % 360) + 360) % 360;
    setLiveRotation(wrappedVal);
    setLocalRotation(wrappedVal);
    applyRotate(wrappedVal, true);
  };

  // Scrub rotation horizontally with mouse drag
  const handleRotateMouseDown = (e) => {
    if (isDimensionDisabled || e.target.tagName === 'INPUT') return;
    e.stopPropagation();
    e.preventDefault();
    const startAngle = liveRotation !== null ? liveRotation : 0;
    handleScrubHelper(
      e,
      startAngle,
      (val) => {
        const raw = parseInt(val, 10) || 0;
        const wrapped = ((raw % 360) + 360) % 360;
        setLiveRotation(wrapped);
        applyRotate(wrapped, false);
      },
      1,
      {
        onEnd: (val, moved) => {
          if (moved) {
            const raw = parseInt(val, 10) || 0;
            const wrapped = ((raw % 360) + 360) % 360;
            applyRotate(wrapped, true);
          }
        }
      }
    );
  };

  // Flip handlers
  const handleFlipH = () => {
    if (isDimensionDisabled) return;
    if (onFlipH) {
      onFlipH();
    } else if (typeof window.editorFlip === 'function') {
      window.editorFlip('h');
    } else {
      window.dispatchEvent(new CustomEvent('editor-flip', { detail: { direction: 'h' } }));
    }
  };

  const handleFlipV = () => {
    if (isDimensionDisabled) return;
    if (onFlipV) {
      onFlipV();
    } else if (typeof window.editorFlip === 'function') {
      window.editorFlip('v');
    } else {
      window.dispatchEvent(new CustomEvent('editor-flip', { detail: { direction: 'v' } }));
    }
  };

  return (
    <div className="bg-white px-[1.2vw] pt-[1.1vw] pb-[0.9vw] border-b border-gray-100 flex-shrink-0 select-none">
      {/* ── Title Header ── */}
      <div className="flex items-center gap-[0.8vw]">
        <span className="text-[0.9vw] font-semibold text-gray-900 whitespace-nowrap">Transform</span>
        <div className="flex-1 h-[1px] bg-gray-200" />
      </div>

      <div className="mt-[1vw] space-y-[0.65vw]">
        {/* ── Row 1: Position : X and Y ── */}
        <div className="flex items-center">
          <span className="text-[0.82vw] font-medium text-gray-800 w-[4.5vw] shrink-0">Position :</span>
          <div className="flex-1 grid grid-cols-[1fr_1.5vw_1fr] items-center gap-[0.25vw]">
            <div
              className={`min-w-0 h-[1.85vw] rounded-[0.35vw] flex items-center justify-between px-[0.5vw] select-none transition-colors ${
                isDimensionDisabled ? 'bg-gray-100/60 cursor-not-allowed' : 'bg-[#F1F3F5] hover:bg-[#eaecee]'
              }`}
            >
              <span
                onPointerDown={isDimensionDisabled ? undefined : handleScrubX}
                title={isDimensionDisabled ? undefined : "Drag horizontally to adjust X"}
                className={`font-semibold text-[0.78vw] select-none pr-[0.25vw] h-full flex items-center ${isDimensionDisabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-800 cursor-ew-resize'}`}
              >
                X
              </span>
              <DimensionInput
                targetId={selectedLayerId}
                targetAttr="x"
                className={`w-full min-w-0 text-right outline-none text-[0.8vw] font-medium ${
                  isDimensionDisabled ? 'text-gray-400 cursor-not-allowed bg-transparent' : 'text-gray-700 cursor-text bg-transparent'
                }`}
                value={convertValue(selectedElementProps?.x || 0)}
                readOnly={isDimensionDisabled}
                onChange={(val) => updatePosition(val, 'x')}
              />
            </div>

            <div />

            <div
              className={`min-w-0 h-[1.85vw] rounded-[0.35vw] flex items-center justify-between px-[0.5vw] select-none transition-colors ${
                isDimensionDisabled ? 'bg-gray-100/60 cursor-not-allowed' : 'bg-[#F1F3F5] hover:bg-[#eaecee]'
              }`}
            >
              <span
                onPointerDown={isDimensionDisabled ? undefined : handleScrubY}
                title={isDimensionDisabled ? undefined : "Drag horizontally to adjust Y"}
                className={`font-semibold text-[0.78vw] select-none pr-[0.25vw] h-full flex items-center ${isDimensionDisabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-800 cursor-ew-resize'}`}
              >
                Y
              </span>
              <DimensionInput
                targetId={selectedLayerId}
                targetAttr="y"
                className={`w-full min-w-0 text-right outline-none text-[0.8vw] font-medium ${
                  isDimensionDisabled ? 'text-gray-400 cursor-not-allowed bg-transparent' : 'text-gray-700 cursor-text bg-transparent'
                }`}
                value={convertValue(selectedElementProps?.y || 0)}
                readOnly={isDimensionDisabled}
                onChange={(val) => updatePosition(val, 'y')}
              />
            </div>
          </div>
        </div>

        {/* ── Row 2: Size : W, Lock, H ── */}
        <div className="flex items-center">
          <span className="text-[0.82vw] font-medium text-gray-800 w-[4.5vw] shrink-0">Size :</span>
          <div className="flex-1 grid grid-cols-[1fr_1.5vw_1fr] items-center gap-[0.25vw]">
            <div
              className={`min-w-0 h-[1.85vw] rounded-[0.35vw] flex items-center justify-between px-[0.5vw] select-none transition-colors ${
                isDimensionDisabled ? 'bg-gray-100/60 cursor-not-allowed' : 'bg-[#F1F3F5] hover:bg-[#eaecee]'
              }`}
            >
              <span
                onPointerDown={isDimensionDisabled ? undefined : handleScrubW}
                title={isDimensionDisabled ? undefined : (isAspectLocked ? "Drag horizontally to adjust Width and Height proportionally" : "Drag horizontally to adjust Width")}
                className={`font-semibold text-[0.78vw] select-none pr-[0.25vw] h-full flex items-center ${isDimensionDisabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-800 cursor-ew-resize'}`}
              >
                W
              </span>
              <DimensionInput
                targetId={selectedLayerId}
                targetAttr="width"
                className={`w-full min-w-0 text-right outline-none text-[0.8vw] font-medium ${
                  isDimensionDisabled ? 'text-gray-400 cursor-not-allowed bg-transparent' : 'text-gray-700 cursor-text bg-transparent'
                }`}
                value={convertValue(selectedElementProps?.w || flipbookDimensions?.width)}
                readOnly={isDimensionDisabled}
                onChange={(val) => handleWidthChange(val)}
                onEditStart={handleSizeEditStart}
                onEditEnd={handleSizeEditEnd}
              />
            </div>

            <div className="flex items-center justify-center">
              <button
                type="button"
                disabled={isDimensionDisabled}
                onClick={handleToggleAspectLock}
                className={`p-[0.2vw] rounded-[0.3vw] transition-colors ${
                  isAspectLocked ? 'text-gray-900 bg-gray-200/80 hover:bg-gray-300/80' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-200'
                } ${isDimensionDisabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
                title={isDimensionDisabled ? undefined : (isAspectLocked ? "Unlock aspect ratio" : "Lock aspect ratio")}
              >
                {isAspectLocked ? (
                  <Lock size="0.8vw" className="text-gray-900" />
                ) : (
                  <Unlock size="0.8vw" className="text-gray-400 hover:text-gray-600" />
                )}
              </button>
            </div>

            <div
              className={`min-w-0 h-[1.85vw] rounded-[0.35vw] flex items-center justify-between px-[0.5vw] select-none transition-colors ${
                isDimensionDisabled ? 'bg-gray-100/60 cursor-not-allowed' : 'bg-[#F1F3F5] hover:bg-[#eaecee]'
              }`}
            >
              <span
                onPointerDown={isDimensionDisabled ? undefined : handleScrubH}
                title={isDimensionDisabled ? undefined : (isAspectLocked ? "Drag horizontally to adjust Height and Width proportionally" : "Drag horizontally to adjust Height")}
                className={`font-semibold text-[0.78vw] select-none pr-[0.25vw] h-full flex items-center ${isDimensionDisabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-800 cursor-ew-resize'}`}
              >
                H
              </span>
              <DimensionInput
                targetId={selectedLayerId}
                targetAttr="height"
                className={`w-full min-w-0 text-right outline-none text-[0.8vw] font-medium ${
                  isDimensionDisabled ? 'text-gray-400 cursor-not-allowed bg-transparent' : 'text-gray-700 cursor-text bg-transparent'
                }`}
                value={convertValue(selectedElementProps?.h || flipbookDimensions?.height)}
                readOnly={isDimensionDisabled}
                onChange={(val) => handleHeightChange(val)}
                onEditStart={handleSizeEditStart}
                onEditEnd={handleSizeEditEnd}
              />
            </div>
          </div>
        </div>

        {/* ── Row 3: Rotate & Flips ── */}
        <div className="flex items-center pt-[0.1vw]">
          <span className="text-[0.82vw] font-medium text-gray-800 w-[4.5vw] shrink-0">Rotate :</span>
          <div className="flex-1 grid grid-cols-[1fr_1.5vw_1fr] items-center gap-[0.25vw]">
            <div
              className={`min-w-0 h-[1.85vw] rounded-[0.35vw] flex items-center justify-between px-[0.5vw] ${
                isDimensionDisabled ? 'bg-gray-100/60 cursor-not-allowed' : 'bg-[#F1F3F5] hover:bg-[#eaecee]'
              }`}
            >
              <span
                onPointerDown={isDimensionDisabled ? undefined : handleRotateMouseDown}
                title={isDimensionDisabled ? undefined : "Drag horizontally to rotate"}
                className={`h-full flex items-center pr-[0.25vw] flex-shrink-0 ${isDimensionDisabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-800 cursor-ew-resize'}`}
              >
                <Icon icon="icon-park-outline:rotate" width="1.05vw" height="1.05vw" />
              </span>
              <input
                type="text"
                size={4}
                disabled={isDimensionDisabled}
                value={isEditingRotation ? localRotation : `${liveRotation !== null ? liveRotation : 0}°`}
                onFocus={() => {
                  if (isDimensionDisabled) return;
                  setIsEditingRotation(true);
                  setLocalRotation(liveRotation !== null ? liveRotation : 0);
                }}
                onBlur={handleRotationBlur}
                onChange={(e) => {
                  if (isDimensionDisabled) return;
                  const val = e.target.value.replace(/[^0-9.-]/g, '');
                  rotationTypedRef.current = true;
                  setLocalRotation(val);
                  if (val !== '' && val !== '-' && !val.endsWith('.') && !isNaN(parseFloat(val))) {
                    const num = parseFloat(val);
                    const wrappedVal = ((num % 360) + 360) % 360;
                    setLiveRotation(wrappedVal);
                    applyRotate(wrappedVal, false);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.target.blur();
                }}
                className={`w-full min-w-0 text-right font-medium text-[0.8vw] bg-transparent outline-none ${
                  isDimensionDisabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-700 cursor-text'
                }`}
              />
            </div>

            <div />

            <div className="min-w-0 flex items-center gap-[0.5vw]">
              <button
                type="button"
                onClick={handleFlipH}
                disabled={isDimensionDisabled}
                title={isDimensionDisabled ? undefined : "Flip Horizontal"}
                className={`w-[1.85vw] h-[1.85vw] rounded-[0.35vw] flex items-center justify-center transition-colors ${
                  isDimensionDisabled ? 'bg-gray-100/60 text-gray-300 cursor-not-allowed' : 'bg-[#F1F3F5] hover:bg-gray-200 active:bg-gray-300 text-gray-800 cursor-pointer shadow-2xs'
                }`}
              >
                <Icon icon="vaadin:flip-h" width="1.05vw" height="1.05vw" />
              </button>
              <button
                type="button"
                onClick={handleFlipV}
                disabled={isDimensionDisabled}
                title={isDimensionDisabled ? undefined : "Flip Vertical"}
                className={`w-[1.85vw] h-[1.85vw] rounded-[0.35vw] flex items-center justify-center transition-colors ${
                  isDimensionDisabled ? 'bg-gray-100/60 text-gray-300 cursor-not-allowed' : 'bg-[#F1F3F5] hover:bg-gray-200 active:bg-gray-300 text-gray-800 cursor-pointer shadow-2xs'
                }`}
              >
                <Icon icon="vaadin:flip-v" width="1.05vw" height="1.05vw" />
              </button>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .virtual-scrub-cursor {
          position: fixed;
          pointer-events: none;
          z-index: 999999;
          transform: translate(-50%, -50%);
          filter: drop-shadow(0 0.2vw 0.4vw rgba(0,0,0,0.4));
        }
        body.is-scrubbing * {
          cursor: ew-resize !important;
          user-select: none !important;
        }
      `}</style>
    </div>
  );
};

export default TransformProperties;

