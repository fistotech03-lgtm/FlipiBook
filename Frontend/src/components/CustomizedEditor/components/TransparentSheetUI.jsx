import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { Icon } from '@iconify/react';
import axios from 'axios';
import ReplaceMediaModal from '../../PageEditor/modals/ReplaceMediaModal';
import { useAuth } from '../../../store/hooks';
import { SHEET_STYLE_DEFAULTS } from '../FlipBookEngine/utils/flipBookHelpers';
import { ElementSlider, HexColorInput, useToast } from '@shared/ui';
import ColorPicker from '@shared/color/ColorPicker';
import { ScrubPercentInput } from '../../PageEditor/properties/controls/propertiesShared';

const MAX_TRANSPARENT_SHEETS = 3;

const DEFAULT_SHEET_PROPERTIES = {
  scale: 100,
  rotate: 0,
  opacity: 100,
  offsetX: 0,
  offsetY: 0,
};

const extractSheetProperties = (source = {}) => ({
  image: source.image,
  imageName: source.imageName,
  imageSize: source.imageSize,
  scale: source.scale !== undefined ? source.scale : 100,
  rotate: source.rotate !== undefined ? source.rotate : 0,
  opacity: source.opacity !== undefined ? source.opacity : 100,
  offsetX: source.offsetX || 0,
  offsetY: source.offsetY || 0,
  blur: source.blur,
  haze: source.haze,
  textureIntensity: source.textureIntensity,
  textureSize: source.textureSize,
  tint: source.tint,
});

const SectionHeader = ({ label }) => (
  <div className="flex items-center gap-[1vw] mb-[0.5vw]">
    <span className="text-[0.8vw] font-semibold text-gray-900 whitespace-nowrap">{label}</span>
    <div className="h-[0.0925vw] bg-gray-200 flex-1"></div>
  </div>
);

const CustomSlider = ({ value, onChange, min = 0, max = 100 }) => {
  const [localValue, setLocalValue] = useState(value);
  const lastCallRef = useRef(0);
  const timeoutRef = useRef(null);

  React.useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleChange = (rawVal) => {
    const val = parseInt(rawVal) || 0;
    setLocalValue(val);

    const now = Date.now();
    if (now - lastCallRef.current >= 40) {
      onChange(val);
      lastCallRef.current = now;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    } else {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        onChange(val);
        lastCallRef.current = Date.now();
      }, 40);
    }
  };

  return (
    <div className="relative flex-1 flex items-center h-[1.2vw]">
      <ElementSlider
        min={min}
        max={max}
        value={localValue}
        onChange={handleChange}
        className="w-full"
      />
    </div>
  );
};

const PositionPad = ({ onMove, onMoveStart, onMoveEnd }) => {
  const createProps = (dir) => ({
    onMouseDown: () => onMoveStart(dir),
    onMouseUp: onMoveEnd,
    onMouseLeave: onMoveEnd,
    onTouchStart: () => onMoveStart(dir),
    onTouchEnd: onMoveEnd,
    onClick: () => onMove(dir)
  });

  return (
    <div className="flex gap-[0.3vw]">
      <button 
        {...createProps('left')}
        className="w-[2vw] h-[5.6vw] border border-gray-200 rounded-[0.2vw] flex items-center justify-center hover:bg-gray-50 transition-colors select-none"
      >
        <Icon icon="lucide:chevron-left" className="text-gray-500 w-[1vw] h-[1vw] pointer-events-none"/>
      </button>
      <div className="flex flex-col gap-[0.3vw]">
         <button 
           {...createProps('up')}
           className="w-[4vw] h-[1.8vw] border border-gray-200 rounded-[0.2vw] flex items-center justify-center hover:bg-gray-50 transition-colors select-none"
         >
           <Icon icon="lucide:chevron-up" className="text-gray-500 w-[1vw] h-[1vw] pointer-events-none"/>
         </button>
         <div className="w-[4vw] h-[1.4vw] flex items-center justify-center text-[0.55vw] text-gray-400 font-medium select-none pointer-events-none">
           Move
         </div>
         <button 
           {...createProps('down')}
           className="w-[4vw] h-[1.8vw] border border-gray-200 rounded-[0.2vw] flex items-center justify-center hover:bg-gray-50 transition-colors select-none"
         >
           <Icon icon="lucide:chevron-down" className="text-gray-500 w-[1vw] h-[1vw] pointer-events-none"/>
         </button>
      </div>
      <button 
        {...createProps('right')}
        className="w-[2vw] h-[5.6vw] border border-gray-200 rounded-[0.2vw] flex items-center justify-center hover:bg-gray-50 transition-colors select-none"
      >
        <Icon icon="lucide:chevron-right" className="text-gray-500 w-[1vw] h-[1vw] pointer-events-none"/>
      </button>
    </div>
  );
};

const generatePageOptions = (total) => {
  if (total <= 0) return ['Page 1'];
  const options = ['Page 1'];
  for (let i = 1; i < total; i += 2) {
    if (i + 1 < total) {
       options.push(`Page ${i + 1}-${i + 2}`);
    } else {
       options.push(`Page ${i + 1}`);
    }
  }
  return options;
};

const getSheetSelectedPages = (sheet) => {
  if (!sheet) return [];
  if (Array.isArray(sheet.pages) && sheet.pages.length > 0) return sheet.pages;
  return sheet.page ? [sheet.page] : [];
};

/**
 * Renders the per-sheet property controls (Add Image, Adjustments, Sheet Texture, Tint Color).
 */
const SheetPropertiesEditor = ({ sheetData, onChangeData, folder, flipbookName, v_id }) => {
  const { user } = useAuth();
  const [showReplaceModal, setShowReplaceModal] = useState(false);
  const [showTintPicker, setShowTintPicker] = useState(false);
  const [tintPickerPos, setTintPickerPos] = useState({ x: 0, y: 0 });

  const offsetRef = useRef({ x: sheetData.offsetX || 0, y: sheetData.offsetY || 0 });
  useEffect(() => {
    offsetRef.current = { x: sheetData.offsetX || 0, y: sheetData.offsetY || 0 };
  }, [sheetData.offsetX, sheetData.offsetY]);

  const dataRef = useRef(sheetData);
  useEffect(() => { dataRef.current = sheetData; }, [sheetData]);

  const onChangeRef = useRef(onChangeData);
  useEffect(() => { onChangeRef.current = onChangeData; }, [onChangeData]);

  const intervalRef = useRef(null);
  useEffect(() => () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
  }, []);

  const stopMove = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = null;
  };

  const handleMove = (dir) => {
    let dx = 0; let dy = 0;
    const step = 2;
    if (dir === 'left') dx = -step;
    if (dir === 'right') dx = step;
    if (dir === 'up') dy = -step;
    if (dir === 'down') dy = step;
    const newOffset = { x: offsetRef.current.x + dx, y: offsetRef.current.y + dy };
    offsetRef.current = newOffset;
    onChangeRef.current({ ...dataRef.current, offsetX: newOffset.x, offsetY: newOffset.y });
  };

  const startMove = (dir) => {
    stopMove();
    handleMove(dir);
    intervalRef.current = setInterval(() => handleMove(dir), 50);
  };

  const handleImageSelect = async (file) => {
    if (!file) return;
    const tempUrl = URL.createObjectURL(file);
    const sizeStr = (file.size / (1024 * 1024)).toFixed(1) + 'MB';

    // 1. Instant local preview
    onChangeRef.current({
      ...dataRef.current,
      image: tempUrl,
      imageName: file.name,
      imageSize: sizeStr
    });

    // 2. Upload to persistent backend storage
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      const formData = new FormData();
      formData.append('action', 'upload');
      formData.append('file', file);
      if (user?.emailId || user?.email) formData.append('emailId', user.emailId || user.email);
      if (user?.userID) formData.append('customUserId', user.userID);
      formData.append('assetType', 'Transparent_Sheet');
      formData.append('folderName', folder || 'My_Flipbooks');
      formData.append('flipbookName', flipbookName || v_id || 'Untitled Document');
      if (v_id) formData.append('v_id', v_id);

      const res = await axios.post(`${backendUrl}/api/flipbook/upload-customized-asset`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        withCredentials: true
      });

      if (res.data?.url) {
        onChangeRef.current({
          ...dataRef.current,
          image: res.data.url,
          imageName: file.name,
          imageSize: sizeStr
        });
      }
    } catch (err) {
      console.warn('[TransparentSheetUI] Upload warning:', err);
    }
  };

  return (
    <div className="space-y-[1.2vw]">
      {/* Add Image on Sheet */}
      <div>
        <SectionHeader label="Add Image on Sheet" />
        {sheetData.image ? (
          <div className="flex items-center gap-[1vw] mt-[0.5vw]">
            <div className="w-[7.5vw] h-[4vw] rounded-[0.2vw] overflow-hidden bg-gray-100 border border-gray-200 flex-shrink-0 flex items-center justify-center">
              <img src={sheetData.image} className="w-full h-full object-contain" alt="Sheet" />
            </div>
            <div className="flex flex-col">
              <span className="text-[0.7vw] text-gray-700 mb-[0.1vw] truncate w-[9vw]">{sheetData.imageName || 'Image Name .jpg'}</span>
              <span className="text-[0.55vw] text-gray-400 mb-[0.5vw]">1920 X 1080 • {sheetData.imageSize || '24MB'}</span>
              <div className="flex items-center gap-[0.4vw]">
                <button onClick={() => setShowReplaceModal(true)} className="px-[0.6vw] py-[0.25vw] bg-gray-50 border border-gray-200 rounded-[0.2vw] text-[0.65vw] text-gray-600 hover:bg-gray-100 transition-colors">
                  Replace Image
                </button>
                <button onClick={() => onChangeData({ ...sheetData, image: null, imageName: null, imageSize: null })} className="p-[0.25vw] px-[0.4vw] bg-gray-50 border border-gray-200 rounded-[0.2vw] text-gray-400 hover:text-red-500 hover:bg-gray-100 transition-colors">
                  <Icon icon="lucide:trash-2" className="w-[0.8vw] h-[0.8vw]" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div 
            onClick={() => setShowReplaceModal(true)}
            className="w-full h-[4.5vw] mt-[0.5vw] border-[1.5px] border-dashed border-gray-300 rounded-[0.4vw] flex items-center justify-center cursor-pointer hover:border-gray-400 transition-colors group"
          >
            <div className="flex items-center gap-[0.5vw] text-gray-500 group-hover:text-gray-700">
              <Icon icon="lucide:plus" className="w-[1vw] h-[1vw]" />
              <span className="text-[0.75vw] font-medium">Add Image</span>
            </div>
          </div>
        )}
        
        {showReplaceModal && (
          <ReplaceMediaModal
            show={showReplaceModal}
            size="small"
            titleText="Add Image"
            buttonText="Add Image"
            onClose={() => setShowReplaceModal(false)}
            onReplace={(file) => {
              handleImageSelect(file);
              setShowReplaceModal(false);
            }}
            mediaType="image"
          />
        )}
      </div>

      {/* Adjustments */}
      <div>
        <SectionHeader label="Adjustments" />
        <div className="flex gap-[1.5vw] mt-[0.8vw]">
          <div className="flex-1 space-y-[0.8vw]">
            <div>
              <div className="flex items-center justify-between mb-[0.2vw]">
                <span className="text-[0.65vw] text-gray-700">Scale :</span>
                <span className="text-[0.65vw] text-gray-700">{sheetData.scale !== undefined ? sheetData.scale : 100}%</span>
              </div>
              <CustomSlider value={sheetData.scale !== undefined ? sheetData.scale : 100} onChange={(val) => onChangeData({ ...sheetData, scale: val })} max={200} />
            </div>
            <div>
              <div className="flex items-center justify-between mb-[0.2vw]">
                <span className="text-[0.65vw] text-gray-700">Rotate :</span>
                <span className="text-[0.65vw] text-gray-700">{sheetData.rotate !== undefined ? sheetData.rotate : 0}&deg;</span>
              </div>
              <CustomSlider value={sheetData.rotate !== undefined ? sheetData.rotate : 0} onChange={(val) => onChangeData({ ...sheetData, rotate: val })} max={360} />
            </div>
            <div>
              <div className="flex items-center justify-between mb-[0.2vw]">
                <span className="text-[0.65vw] text-gray-700">Opacity :</span>
                <span className="text-[0.65vw] text-gray-700">{sheetData.opacity !== undefined ? sheetData.opacity : 100}%</span>
              </div>
              <CustomSlider value={sheetData.opacity !== undefined ? sheetData.opacity : 100} onChange={(val) => onChangeData({ ...sheetData, opacity: val })} />
            </div>
          </div>

          <div>
            <div className="text-[0.65vw] text-gray-700 mb-[0.4vw]">Position :</div>
            <PositionPad onMove={handleMove} onMoveStart={startMove} onMoveEnd={stopMove} />
          </div>
        </div>
      </div>

      {/* Sheet Texture */}
      <div>
        <SectionHeader label="Sheet Texture" />
        {(() => {
          const v = (key) => (sheetData[key] !== undefined && sheetData[key] !== null && sheetData[key] !== '' ? sheetData[key] : SHEET_STYLE_DEFAULTS[key]);
          const row = (label, valueText, children) => (
            <div>
              <div className="flex items-center justify-between mb-[0.2vw]">
                <span className="text-[0.65vw] text-gray-700">{label} :</span>
                <span className="text-[0.65vw] text-gray-700">{valueText}</span>
              </div>
              {children}
            </div>
          );
          return (
            <div className="mt-[0.8vw] space-y-[0.8vw]">
              <div className="grid grid-cols-2 gap-x-[1.2vw] gap-y-[0.8vw]">
                {row("Blur", `${v('blur')}px`, <CustomSlider value={Number(v('blur'))} onChange={(val) => onChangeData({ ...sheetData, blur: val })} max={20} />)}
                {row("Haze", `${v('haze')}%`, <CustomSlider value={Number(v('haze'))} onChange={(val) => onChangeData({ ...sheetData, haze: val })} />)}
                {row("Texture Intensity", `${v('textureIntensity')}%`, <CustomSlider value={Number(v('textureIntensity'))} onChange={(val) => onChangeData({ ...sheetData, textureIntensity: val })} />)}
                {row("Texture Size", `${v('textureSize')}%`, <CustomSlider value={Number(v('textureSize'))} onChange={(val) => onChangeData({ ...sheetData, textureSize: val })} min={50} max={300} />)}
              </div>

              {(() => {
                const tintStr = v('tint') || '#F3F4F6';
                const hexValue = (tintStr.length === 9 ? tintStr.slice(0, 7) : tintStr).toUpperCase();
                const opacityPct = tintStr.length === 9
                  ? Math.round((parseInt(tintStr.slice(7, 9), 16) / 255) * 100)
                  : 100;
                const updateTintColor = (nextHex, nextOpacityPct) => {
                  const cleanHex = (nextHex || '#F3F4F6').slice(0, 7).toUpperCase();
                  const alphaHex = nextOpacityPct < 100
                    ? Math.round((nextOpacityPct / 100) * 255).toString(16).padStart(2, '0').toUpperCase()
                    : '';
                  onChangeData({ ...sheetData, tint: cleanHex + alphaHex });
                };

                return (
                  <div className="flex flex-col gap-[0.35vw]">
                    <div className="flex items-center justify-between">
                      <span className="text-[0.72vw] font-medium text-gray-800">Tint Color</span>
                      <button
                        type="button"
                        title="Reset texture settings"
                        onClick={() => onChangeData({ ...sheetData, blur: undefined, haze: undefined, tint: undefined, textureIntensity: undefined, textureSize: undefined })}
                        className="text-gray-400 hover:text-[#E05638] transition-colors cursor-pointer"
                      >
                        <Icon icon="mdi:restore" className="w-[0.95vw] h-[0.95vw]" />
                      </button>
                    </div>
                    <div className="flex items-center gap-[0.6vw]">
                      <button
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setTintPickerPos({ x: rect.left, y: rect.top });
                          setShowTintPicker((prev) => !prev);
                        }}
                        className="w-[3.6vw] h-[2vw] rounded-[0.4vw] border border-gray-300 shadow-2xs cursor-pointer flex-shrink-0 relative overflow-hidden transition-transform hover:scale-105"
                        style={{ backgroundColor: tintStr }}
                        title="Tint Color"
                      />
                      <div className="flex-1 h-[2vw] rounded-[0.4vw] border border-gray-300 bg-white flex items-center justify-between px-[0.7vw] hover:border-gray-400 transition-colors">
                        <HexColorInput
                          type="text"
                          value={hexValue}
                          onChange={(val) => {
                            let nextHex = typeof val === 'string' ? val : (val?.target?.value || '');
                            if (nextHex && !nextHex.startsWith('#')) nextHex = '#' + nextHex;
                            updateTintColor(nextHex || '#F3F4F6', opacityPct);
                          }}
                          className="text-[0.8vw] font-medium text-gray-800 outline-none bg-transparent w-[5.5vw] uppercase"
                          maxLength={7}
                        />
                        <ScrubPercentInput
                          value={opacityPct}
                          onChange={(clamped) => updateTintColor(hexValue, clamped)}
                        />
                      </div>
                    </div>
                    {showTintPicker && ReactDOM.createPortal(
                      <div
                        className="fixed z-[5000]"
                        style={{
                          left: `${Math.min(Math.max(12, tintPickerPos.x - 240), typeof window !== 'undefined' ? window.innerWidth - 280 : tintPickerPos.x)}px`,
                          top: `${Math.min(Math.max(12, tintPickerPos.y - 120), typeof window !== 'undefined' ? window.innerHeight - 360 : tintPickerPos.y)}px`,
                        }}
                      >
                        <ColorPicker
                          color={hexValue}
                          opacity={opacityPct}
                          onChange={(color) => {
                            const clean = (color || '#F3F4F6').slice(0, 7).toUpperCase();
                            updateTintColor(clean, opacityPct);
                          }}
                          onOpacityChange={(newOpacity) => {
                            updateTintColor(hexValue, newOpacity);
                          }}
                          onClose={() => setShowTintPicker(false)}
                          disableGradient={true}
                          hidePalette={true}
                          title="Tint Color"
                        />
                      </div>,
                      document.body
                    )}
                  </div>
                );
              })()}
            </div>
          );
        })()}
      </div>
    </div>
  );
};

const SheetCard = ({ sheet, onUpdate, onDelete, pageCount = 0, usedPages = [], maxSheets = MAX_TRANSPARENT_SHEETS, onLimitExceeded, folder, flipbookName, v_id }) => {
  const [isExpanded, setIsExpanded] = useState(sheet.isExpanded !== false);
  const [isPageMenuOpen, setIsPageMenuOpen] = useState(false);
  const [collapsedPages, setCollapsedPages] = useState({});
  const pageDropdownRef = useRef(null);

  const sheetRef = useRef(sheet);
  useEffect(() => { sheetRef.current = sheet; }, [sheet]);
  const onUpdateRef = useRef(onUpdate);
  useEffect(() => { onUpdateRef.current = onUpdate; }, [onUpdate]);

  const selectedPages = getSheetSelectedPages(sheet);
  const usedSet = new Set(usedPages);
  const pageOptions = generatePageOptions(pageCount).filter(
    (opt) => selectedPages.includes(opt) || !usedSet.has(opt)
  );

  useEffect(() => {
    if (!isPageMenuOpen) return;
    const handleOutside = (e) => {
      if (pageDropdownRef.current && !pageDropdownRef.current.contains(e.target)) {
        setIsPageMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsPageMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isPageMenuOpen]);

  const clearSelectedPages = () => {
    onUpdate({
      ...sheet,
      pages: [],
      page: '',
      pageConfigs: undefined
    });
    setIsPageMenuOpen(false);
  };

  const togglePageOption = (opt) => {
    const exists = selectedPages.includes(opt);
    if (!exists && usedSet.size + selectedPages.length >= maxSheets) {
      onLimitExceeded?.();
      return;
    }

    const existingConfigs = { ...(sheet.pageConfigs || {}) };
    if (selectedPages.length === 1 && !existingConfigs[selectedPages[0]]) {
      existingConfigs[selectedPages[0]] = extractSheetProperties(sheet);
    }

    const nextPages = exists
      ? selectedPages.filter((p) => p !== opt)
      : [...selectedPages, opt];

    if (exists) {
      delete existingConfigs[opt];
    } else if (!existingConfigs[opt]) {
      existingConfigs[opt] = selectedPages.length === 0
        ? extractSheetProperties(sheet)
        : { ...DEFAULT_SHEET_PROPERTIES };
    }

    if (nextPages.length === 1) {
      const singleProps = existingConfigs[nextPages[0]] || extractSheetProperties(sheet);
      onUpdate({
        ...sheet,
        ...singleProps,
        pages: nextPages,
        page: nextPages[0],
        pageConfigs: existingConfigs
      });
    } else {
      onUpdate({
        ...sheet,
        pages: nextPages,
        page: nextPages[0] || '',
        pageConfigs: nextPages.length > 0 ? existingConfigs : undefined
      });
    }
  };

  const updatePageProperties = (targetPageLabel, updatedProps) => {
    const current = sheetRef.current;
    const currentPages = getSheetSelectedPages(current);
    const cleaned = extractSheetProperties(updatedProps);

    if (!targetPageLabel || currentPages.length <= 1) {
      const nextConfigs = targetPageLabel
        ? { ...(current.pageConfigs || {}), [targetPageLabel]: cleaned }
        : current.pageConfigs;
      onUpdateRef.current({
        ...current,
        ...cleaned,
        ...(nextConfigs ? { pageConfigs: nextConfigs } : {})
      });
      return;
    }

    const nextConfigs = {
      ...(current.pageConfigs || {}),
      [targetPageLabel]: cleaned
    };
    onUpdateRef.current({
      ...current,
      pageConfigs: nextConfigs
    });
  };

  const selectedLabel =
    selectedPages.length === 0
      ? 'Select Page'
      : selectedPages.length === 1
      ? selectedPages[0]
      : `${selectedPages.length} Pages`;

  return (
    <div className="border border-gray-200 rounded-[0.5vw] bg-white mb-[0.8vw]">
      {/* Header */}
      <div className={`flex items-center justify-between px-[0.8vw] py-[0.6vw] bg-[#fdfdfd] border-b border-gray-100 ${isExpanded ? 'rounded-t-[0.5vw]' : 'rounded-[0.5vw]'}`}>
        <div className="flex items-center gap-[1vw]">
           <span className="text-[0.75vw] font-semibold text-gray-800">Sheet At</span>
           <div ref={pageDropdownRef} className={`relative select-none ${isPageMenuOpen ? 'z-[105]' : ''}`} style={{ width: '7.5vw' }}>
             <button
               type="button"
               onClick={(e) => {
                 e.stopPropagation();
                 setIsPageMenuOpen((prev) => !prev);
               }}
               className={`w-full flex items-center justify-between !bg-gray-100 !h-[1.8vw] !min-h-[1.8vw] px-[0.65vw] rounded-[0.45vw] text-[0.78vw] font-semibold shadow-2xs transition-all cursor-pointer ${
                 isPageMenuOpen ? 'border-2 border-[#E05638]' : 'border border-transparent hover:border-gray-300'
               }`}
             >
               <span className="truncate font-semibold text-gray-800 text-left">
                 {selectedLabel}
               </span>
               <Icon
                 icon="lucide:chevron-down"
                 className={`w-[0.9vw] h-[0.9vw] text-gray-500 flex-shrink-0 ml-[0.3vw] transition-transform duration-200 ${isPageMenuOpen ? 'rotate-180 text-[#E05638]' : ''}`}
               />
             </button>

             {isPageMenuOpen && (
               <div
                 className="absolute top-full left-0 right-0 mt-[0.35vw] bg-white border border-gray-100 rounded-[0.55vw] shadow-xl overflow-hidden z-[110] flex flex-col py-[0.3vw] max-h-[14vw] overflow-y-auto custom-scrollbar"
                 onClick={(e) => e.stopPropagation()}
               >
                 <button
                   type="button"
                   onClick={clearSelectedPages}
                   className={`w-full text-left flex items-center justify-between px-[0.85vw] py-[0.45vw] text-[0.78vw] font-semibold transition-colors cursor-pointer ${
                     selectedPages.length === 0 ? 'text-[#E05638] bg-[#FFF2EE]' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                   }`}
                 >
                   <span className="truncate">Select Page</span>
                   {selectedPages.length === 0 && (
                     <Icon icon="lucide:check" className="w-[0.85vw] h-[0.85vw] text-[#E05638] flex-shrink-0 ml-[0.4vw]" />
                   )}
                 </button>
                 {pageOptions.length === 0 ? (
                   <div className="px-[0.7vw] py-[0.45vw] text-[0.72vw] text-gray-400 text-center">
                     No pages available
                   </div>
                 ) : (
                   pageOptions.map((opt) => {
                     const isChecked = selectedPages.includes(opt);
                     return (
                       <button
                         key={opt}
                         type="button"
                         onClick={() => togglePageOption(opt)}
                         className={`w-full text-left flex items-center justify-between px-[0.85vw] py-[0.45vw] text-[0.78vw] font-semibold transition-colors cursor-pointer ${
                           isChecked ? 'text-[#E05638] bg-[#FFF2EE]' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                         }`}
                       >
                         <span className="truncate">{opt}</span>
                         {isChecked && (
                           <Icon icon="lucide:check" className="w-[0.85vw] h-[0.85vw] text-[#E05638] flex-shrink-0 ml-[0.4vw]" />
                         )}
                       </button>
                     );
                   })
                 )}
               </div>
             )}
           </div>
        </div>
        <div className="flex items-center gap-[0.8vw]">
           <button 
             onClick={() => setIsExpanded(!isExpanded)}
             className={`text-gray-500 hover:text-gray-800 transition-colors ${isExpanded ? 'text-[#4D47FF]' : ''}`}
           >
             <Icon icon="lucide:sliders-horizontal" className="w-[0.9vw] h-[0.9vw]" />
           </button>
           <button onClick={onDelete} className="text-red-400 hover:text-red-600 transition-colors">
             <Icon icon="lucide:trash-2" className="w-[0.9vw] h-[0.9vw]" />
           </button>
        </div>
      </div>
      
      {/* Body */}
      {isExpanded && (
        <div className="p-[1vw] pt-[0.8vw]">
          {selectedPages.length <= 1 ? (
            <SheetPropertiesEditor
              sheetData={selectedPages[0] && sheet.pageConfigs?.[selectedPages[0]]
                ? { ...sheet, ...sheet.pageConfigs[selectedPages[0]] }
                : sheet}
              onChangeData={(nextData) => updatePageProperties(selectedPages[0] || '', nextData)}
              folder={folder}
              flipbookName={flipbookName}
              v_id={v_id}
            />
          ) : (
            <div className="space-y-[1vw]">
              {selectedPages.map((pageLabel) => {
                const isPageCollapsed = Boolean(collapsedPages[pageLabel]);
                const pageProps = sheet.pageConfigs?.[pageLabel] || { ...DEFAULT_SHEET_PROPERTIES };
                return (
                  <div key={pageLabel} className="border border-gray-200 rounded-[0.45vw] bg-gray-50/40 overflow-hidden">
                    <div
                      onClick={() => setCollapsedPages((prev) => ({ ...prev, [pageLabel]: !prev[pageLabel] }))}
                      className="flex items-center justify-between px-[0.75vw] py-[0.5vw] bg-[#fafafa] border-b border-gray-100 cursor-pointer select-none"
                    >
                      <span className="text-[0.75vw] font-semibold text-[#E05638] bg-[#FFF2EE] px-[0.55vw] py-[0.15vw] rounded-[0.3vw]">
                        {pageLabel}
                      </span>
                      <div className="flex items-center gap-[0.5vw]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePageOption(pageLabel);
                          }}
                          title={`Remove ${pageLabel}`}
                          className="text-red-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Icon icon="lucide:trash-2" className="w-[0.85vw] h-[0.85vw]" />
                        </button>
                        <Icon
                          icon="lucide:chevron-down"
                          className={`w-[0.85vw] h-[0.85vw] text-gray-500 transition-transform duration-200 ${isPageCollapsed ? '-rotate-90' : ''}`}
                        />
                      </div>
                    </div>
                    {!isPageCollapsed && (
                      <div className="p-[0.85vw] bg-white">
                        <SheetPropertiesEditor
                          sheetData={pageProps}
                          onChangeData={(nextData) => updatePageProperties(pageLabel, nextData)}
                          folder={folder}
                          flipbookName={flipbookName}
                          v_id={v_id}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const TransparentSheetSection = ({
  bookAppearanceSettings,
  onUpdateBookAppearance,
  pages = [],
  folder,
  flipbookName,
  v_id
}) => {
  const toast = useToast();

  const [limitMessage, setLimitMessage] = useState('');
  const limitTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (limitTimerRef.current) clearTimeout(limitTimerRef.current);
    };
  }, []);

  const showLimitMessage = (msg = `Maximum ${MAX_TRANSPARENT_SHEETS} transparent sheets allowed.`) => {
    setLimitMessage(msg);
    if (toast && typeof toast.warning === 'function') {
      toast.warning(msg, { title: 'Limit Reached' });
    }
    if (limitTimerRef.current) clearTimeout(limitTimerRef.current);
    limitTimerRef.current = setTimeout(() => setLimitMessage(''), 4000);
  };

  const sheets = bookAppearanceSettings?.transparentSheets || [];
  const visiblePageCount = (pages || []).filter((p) => !p?.isHidden).length;
  const allPageOptions = generatePageOptions(visiblePageCount);
  const allUsedPagesSet = new Set(sheets.flatMap((s) => getSheetSelectedPages(s)));
  const isMaxReached = sheets.length >= MAX_TRANSPARENT_SHEETS || allUsedPagesSet.size >= MAX_TRANSPARENT_SHEETS;
  const canAddMoreSheets = !isMaxReached && allUsedPagesSet.size < allPageOptions.length && sheets.length < allPageOptions.length;

  const addSheet = () => {
    if (isMaxReached) {
      showLimitMessage(`Maximum ${MAX_TRANSPARENT_SHEETS} transparent sheets allowed.`);
      return;
    }
    if (!canAddMoreSheets) {
      showLimitMessage('All page positions already have a transparent sheet.');
      return;
    }
    const newSheet = {
      id: Date.now(),
      page: '',
      pages: [],
      isExpanded: true,
      ...DEFAULT_SHEET_PROPERTIES
    };
    setLimitMessage('');
    onUpdateBookAppearance({ ...bookAppearanceSettings, transparentSheets: [...sheets, newSheet] });
  };

  const updateSheet = (updatedSheet, targetIndex) => {
    const prevSelected = getSheetSelectedPages(sheets[targetIndex]);
    const nextSelected = getSheetSelectedPages(updatedSheet);
    const otherUsed = new Set(
      sheets.flatMap((s, idx) => (idx === targetIndex ? [] : getSheetSelectedPages(s)))
    );
    const dedupedPages = nextSelected.filter((p) => !otherUsed.has(p));
    if (dedupedPages.length > prevSelected.length && otherUsed.size + dedupedPages.length > MAX_TRANSPARENT_SHEETS) {
      showLimitMessage(`Maximum ${MAX_TRANSPARENT_SHEETS} transparent sheets allowed.`);
      return;
    }
    const normalizedSheet = {
      ...updatedSheet,
      pages: dedupedPages,
      page: dedupedPages[0] || ''
    };
    const newSheets = sheets.map((s, idx) => (idx === targetIndex ? normalizedSheet : s));
    onUpdateBookAppearance({ ...bookAppearanceSettings, transparentSheets: newSheets });
  };

  const deleteSheet = (targetIndex) => {
    setLimitMessage('');
    const newSheets = sheets.filter((_, idx) => idx !== targetIndex);
    onUpdateBookAppearance({ ...bookAppearanceSettings, transparentSheets: newSheets });
  };

  return (
    <div className="pt-[1.5vw]">
      <div className="flex items-center gap-[1vw] mb-[1vw]">
        <span className="text-[0.85vw] font-bold text-gray-900 whitespace-nowrap">Transparent Sheet</span>
        <div className="h-[0.0925vw] bg-gray-200 flex-1"></div>
      </div>

      <div className="space-y-[0.8vw]">
        {sheets.map((sheet, index) => {
          const otherUsedPages = sheets.flatMap((s, idx) =>
            idx === index ? [] : getSheetSelectedPages(s)
          );
          return (
            <SheetCard 
              key={sheet.id || index} 
              sheet={sheet} 
              onUpdate={(updated) => updateSheet(updated, index)} 
              onDelete={() => deleteSheet(index)} 
              pageCount={visiblePageCount}
              usedPages={otherUsedPages}
              maxSheets={MAX_TRANSPARENT_SHEETS}
              onLimitExceeded={() => showLimitMessage(`Maximum ${MAX_TRANSPARENT_SHEETS} transparent sheets allowed.`)}
              folder={folder}
              flipbookName={flipbookName}
              v_id={v_id}
            />
          );
        })}
      </div>

      {limitMessage && (
        <div className="mt-[0.5vw] px-[0.75vw] py-[0.45vw] rounded-[0.4vw] bg-amber-50 border border-amber-200 text-amber-700 text-[0.7vw] font-medium flex items-center gap-[0.4vw]">
          <Icon icon="lucide:alert-circle" className="w-[0.9vw] h-[0.9vw] flex-shrink-0" />
          <span>{limitMessage}</span>
        </div>
      )}

      <button 
        type="button"
        onClick={addSheet}
        aria-disabled={!canAddMoreSheets}
        title={canAddMoreSheets ? "Add Transparent Sheet" : (isMaxReached ? `Maximum ${MAX_TRANSPARENT_SHEETS} transparent sheets allowed` : "All page positions already have a transparent sheet")}
        className={`w-full mt-[0.5vw] flex items-center justify-center gap-[0.5vw] py-[0.6vw] rounded-[0.4vw] transition-colors text-[0.75vw] font-medium ${
          canAddMoreSheets
            ? "bg-[#e3e3e3] text-gray-700 hover:bg-gray-300 cursor-pointer"
            : "bg-gray-100 text-gray-400 opacity-45 cursor-not-allowed"
        }`}
      >
        <Icon icon="lucide:plus" className="w-[0.9vw] h-[0.9vw]" />
        Add Transparent Sheet
      </button>
    </div>
  );
};

export default TransparentSheetSection;
