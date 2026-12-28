import React from 'react';
import { Icon } from '@iconify/react';
import ShelfBookSlot from './ShelfBookSlot';

// Orange Shelf Assets
import orangeShelfImg from '../../../../assets/Bookshelf/orange_shelf/orange_shelf.png';
import orangeSheet from '../../../../assets/Bookshelf/orange_shelf/orangesheet.png';
import orangeBase from '../../../../assets/Bookshelf/orange_shelf/base.png';
import orangeLeftWood from '../../../../assets/Bookshelf/orange_shelf/leftwood.png';
import orangeWaveShelf from '../../../../assets/Bookshelf/orange_shelf/shelf.png';
import orangeLamp from '../../../../assets/Bookshelf/orange_shelf/lamp.png';
import orangeGlobe from '../../../../assets/Bookshelf/orange_shelf/globedecor.png';
import orangeShelfPlant from '../../../../assets/Bookshelf/orange_shelf/shelfplant.png';
import orangeBookDecor from '../../../../assets/Bookshelf/orange_shelf/bookdecor.png';
import orangePlant from '../../../../assets/Bookshelf/orange_shelf/plant.png';
import PullRopeSwitch from './PullRopeSwitch';

// ============================================================================
// MANUAL PERCENTAGE ADJUSTMENT CONFIGURATION FOR ORANGE SHELF
// Coupled directly to the wave shelf wrapper (1061 / 279 aspect ratio)
// Adjust percentages directly here for both Non-Full View (normal) and Full View (fullView)
// ============================================================================
export const ORANGE_SHELF_CONFIG = {
  // Non-Full View (Default Inline Shelf Screen)
  normal: {
    upperShelf: {
      left: '18.82%',          // Shift portrait book left / right (relative to wave plank)
      landscapeLeft: '15.40%', // Shift landscape book left / right (relative to wave plank)
      bottom: '87.8%',         // Resting baseline flush on upper wave tier
      portraitWidth: '18.63%',
      landscapeWidth: '25.67%',
      squareWidth: '21.86%'
    },
    lowerShelf: {
      left: '64.07%',          // Shift portrait book left / right (relative to wave plank)
      landscapeLeft: '60.46%', // Shift landscape book left / right (relative to wave plank)
      bottom: '32.6%',         // Resting baseline flush on lower wave tier
      portraitWidth: '18.63%',
      landscapeWidth: '25.67%',
      squareWidth: '21.86%'
    }
  },

  // Full View (Fullscreen Mode) - Coupled to wave shelf baseline
  fullView: {
    upperShelf: {
      left: '18.82%',
      landscapeLeft: '15.40%',
      bottom: '87.8%',
      portraitWidth: '18.63%',
      landscapeWidth: '25.67%',
      squareWidth: '21.86%'
    },
    lowerShelf: {
      left: '64.07%',
      landscapeLeft: '60.46%',
      bottom: '32.6%',
      portraitWidth: '18.63%',
      landscapeWidth: '25.67%',
      squareWidth: '21.86%'
    }
  }
};

const OrangeShelf = ({
  filteredBooks,
  decors,
  setDecors,
  showLightSwitch = true,
  selectedLightTheme,
  openMenuId,
  setOpenMenuId,
  hoveredInfoId,
  setHoveredInfoId,
  draggedBookIndex,
  handleDragStart,
  handleDragOver,
  handleDrop,
  handleDragEnd,
  handleRemoveBook,
  setSelectedBookIdsToAdd,
  setAddBookSearch,
  setShowAddBookModal,
  LazyPreview,
  backendUrl,
  currentUserEmail,
  isFs = false
}) => {
  return (
    <>
      {/* 1. Right Wood Slats Panel */}
      <div
        className="absolute right-0 top-0 pointer-events-none z-10"
        style={{
          width: '9.63%',
          bottom: '10.6%'
        }}
      >
        <img
          src={orangeLeftWood}
          alt="Wood Panel"
          className="w-full h-full block object-cover object-top"
        />
      </div>

      {/* 1b. Wall Light Switch on right side wood top */}
      {showLightSwitch && (
        <PullRopeSwitch
          variant="orange"
          isOn={Boolean(decors?.lights)}
          onToggle={() => {
            if (typeof setDecors === 'function') {
              setDecors(prev => ({ ...prev, lights: !prev.lights }));
            }
          }}
          right="3.3%"
          top="0%"
          ropeLength={isFs ? 92 : 76}
          zIndex={25}
        />
      )}

      {/* 2. Base Credenza along the bottom */}
      <div
        className="absolute left-0 w-full pointer-events-none z-10"
        style={{
          bottom: 0,
          height: '10.6%'
        }}
      >
        <img
          src={orangeBase}
          alt="Base Credenza"
          className="w-full h-full block object-fill"
        />
      </div>

      {/* 3, 8 & 9. Floating Modern Wave Shelf with Coupled Books (1061 / 279 aspect ratio) */}
      {(() => {
        const modeKey = isFs ? 'fullView' : 'normal';
        const modeCfg = ORANGE_SHELF_CONFIG[modeKey];
        const isAnySlotActive = [0, 1].some(slotIdx => (
          hoveredInfoId?.includes(`orange-shelf-${slotIdx}`) ||
          openMenuId?.includes(`orange-shelf-${slotIdx}`)
        ));

        return (
          <div
            className={`absolute pointer-events-none ${isAnySlotActive ? 'z-[100]' : 'z-20'}`}
            style={{
              left: '18.4%',
              top: '43.5%',
              width: '52.6%',
              aspectRatio: '1061 / 279'
            }}
          >
            <img
              src={orangeWaveShelf}
              alt="Wave Shelf"
              className="w-full h-full block drop-shadow-md pointer-events-none"
            />

            {[
              { slotIdx: 0, cfg: modeCfg.upperShelf, tooltipPlacement: 'right' },
              { slotIdx: 1, cfg: modeCfg.lowerShelf, tooltipPlacement: 'left' }
            ].map(({ slotIdx, cfg, tooltipPlacement }) => {
              const book = filteredBooks && filteredBooks[slotIdx];
              const rawOri = (book?.orientation || book?.rawBook?.orientation || '').toLowerCase();
              const isLandscape = rawOri.includes('landscape') || rawOri.includes('horizontal') || book?.isLandscape || /landscape/i.test(book?.title || '') || /landscape/i.test(book?.rawBook?.flipbookName || '');
              const isSlotActive = hoveredInfoId?.includes(`orange-shelf-${slotIdx}`) || openMenuId?.includes(`orange-shelf-${slotIdx}`);

              return (
                <div
                  key={`orange-slot-${slotIdx}`}
                  className={`absolute flex items-end justify-center pointer-events-auto ${
                    isSlotActive ? 'z-[100]' : 'z-20'
                  }`}
                  style={{
                    left: isLandscape ? cfg.landscapeLeft : cfg.left,
                    bottom: cfg.bottom,
                    width: isLandscape ? cfg.landscapeWidth : cfg.portraitWidth
                  }}
                >
                  {!book ? (
                    <div
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, slotIdx)}
                      className="w-full flex flex-col justify-end items-center z-10"
                    >
                      <div
                        onClick={() => {
                          setSelectedBookIdsToAdd([]);
                          setAddBookSearch('');
                          setShowAddBookModal(true);
                        }}
                        className="w-full aspect-[1/1.42] rounded-[0.35vw] border border-dashed border-white/60 hover:border-white transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer group bg-white/10 hover:bg-white/20 backdrop-blur-[1px] shadow-sm"
                        title="Add Book"
                      >
                        <div className="relative flex items-center justify-center text-white transition-transform group-hover:scale-110">
                          <Icon icon="mdi:book-open-outline" className="w-5 h-5 text-white/90" />
                          <span className="absolute -bottom-1 -right-1 text-[10px] font-black text-white leading-none">+</span>
                        </div>
                        <span className="text-[9px] font-medium text-white/90 group-hover:text-white tracking-wide">
                          Add Book
                        </span>
                      </div>
                    </div>
                  ) : (
                    <ShelfBookSlot
                      key={book.v_id || `orange-book-${slotIdx}`}
                      book={book}
                      bookIndex={slotIdx}
                      bIdx={slotIdx}
                      tooltipPlacement={tooltipPlacement}
                      shelfKey={isFs ? `fs-orange-shelf-${slotIdx}` : `orange-shelf-${slotIdx}`}
                      openMenuId={openMenuId}
                      setOpenMenuId={setOpenMenuId}
                      hoveredInfoId={hoveredInfoId}
                      setHoveredInfoId={setHoveredInfoId}
                      handleDragStart={handleDragStart}
                      handleDragOver={handleDragOver}
                      handleDrop={handleDrop}
                      handleDragEnd={handleDragEnd}
                      draggedBookIndex={draggedBookIndex}
                      handleRemoveBook={handleRemoveBook}
                      backendUrl={backendUrl}
                      currentUserEmail={currentUserEmail}
                      LazyPreviewComponent={LazyPreview}
                      widthOverride="100%"
                    />
                  )}
                </div>
              );
            })}
            {/* 4. Globe Decor on upper wave shelf tier - coupled to wave shelf so base rests flush on shelf */}
            {decors.globeDecor !== false && (
              <div
                className="absolute pointer-events-none z-20"
                style={{
                  left: '1.5%',
                  bottom: '63.5%',
                  width: '17.5%'
                }}
              >
                <img
                  src={orangeGlobe}
                  alt="Globe Decor"
                  className="w-full h-auto block drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]"
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* 5. Shelf Plant on lower wave shelf tier - resting firmly on the shelf edge */}
      {decors.shelfPlant !== false && (
        <div
          className="absolute pointer-events-none z-20"
          style={{
            left: '62.2%',
            top: '43.2%',
            width: '10.2%'
          }}
        >
          <img
            src={orangeShelfPlant}
            alt="Shelf Plant"
            className="w-full h-auto block drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]"
          />
        </div>
      )}

      {/* 6. Wall Sconce Lamp with Light Glow on Right Slats */}
      <div
        className="absolute pointer-events-none z-20"
        style={{
          right: '11.2%',
          top: '6.8%',
          width: '11.0%'
        }}
      >
        {/* Ambient Wall Wash radiating smoothly behind the entire lamp */}
        {decors.lights && (
          <div
            className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-300 z-0"
            style={{
              left: '38%',
              top: '22%',
              width: '360%',
              height: '360%',
              background: selectedLightTheme === 'light1'
                ? 'radial-gradient(circle, rgba(254, 240, 138, 0.45) 0%, rgba(251, 191, 36, 0.18) 35%, rgba(217, 119, 6, 0.04) 65%, transparent 100%)'
                : selectedLightTheme === 'light2'
                  ? 'radial-gradient(circle, rgba(255, 255, 255, 0.45) 0%, rgba(248, 250, 252, 0.18) 35%, rgba(226, 232, 240, 0.04) 65%, transparent 100%)'
                  : 'radial-gradient(circle, rgba(186, 230, 253, 0.45) 0%, rgba(147, 197, 253, 0.20) 35%, rgba(96, 165, 250, 0.04) 65%, transparent 100%)',
              filter: 'blur(30px)',
              mixBlendMode: 'screen'
            }}
          />
        )}

        {/* 1. Base Lamp Image: Always in its original golden metal tones (untouched holder/plate) */}
        <img
          src={orangeLamp}
          alt="Wall Sconce"
          className="w-full h-auto block drop-shadow-md relative z-10 transition-all duration-300"
          style={{
            filter: decors.lights
              ? (selectedLightTheme === 'light1'
                ? 'brightness(1.15) contrast(1.02) drop-shadow(0 0 16px rgba(251, 191, 36, 0.55))'
                : selectedLightTheme === 'light2'
                  ? 'brightness(1.18) contrast(1.02) drop-shadow(0 0 16px rgba(255, 255, 255, 0.65))'
                  : 'brightness(1.15) contrast(1.02) drop-shadow(0 0 16px rgba(96, 165, 250, 0.60))')
              : 'none'
          }}
        />

        {/* 2. Top Shade Color Transformation: Strictly clipped to the upper lampshade (0% - 41.5% height), keeping the metallic holder & arm 100% golden */}
        {decors.lights && selectedLightTheme !== 'light1' && (
          <div
            className="absolute inset-0 pointer-events-none z-20 overflow-hidden"
            style={{
              clipPath: 'polygon(0% 0%, 100% 0%, 100% 41.5%, 0% 41.5%)'
            }}
          >
            <img
              src={orangeLamp}
              alt="Lamp Shade Glow"
              className="w-full h-auto block transition-all duration-300"
              style={{
                filter: selectedLightTheme === 'light2'
                  ? 'brightness(1.22) contrast(1.05) saturate(0.12)'
                  : 'brightness(1.20) contrast(1.05) hue-rotate(185deg) saturate(1.4)'
              }}
            />
          </div>
        )}
      </div>

      {/* 7. Decors on Credenza: Books Stack and Plant in Pot - firmly landed on bottom credenza tabletop */}
      {decors.bookDecor !== false && (
        <div
          className="absolute pointer-events-none z-20"
          style={{
            right: '10.8%',
            bottom: '7.0%',
            width: '7.8%'
          }}
        >
          <img
            src={orangeBookDecor}
            alt="Books Decor"
            className="w-full h-auto block drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]"
          />
        </div>
      )}

      {decors.basePlant !== false && (
        <div
          className="absolute pointer-events-none z-20"
          style={{
            right: '3.6%',
            bottom: '7.0%',
            width: '9.8%'
          }}
        >
          <img
            src={orangePlant}
            alt="Plant Decor"
            className="w-full h-auto block drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]"
          />
        </div>
      )}

    </>
  );
};

export default OrangeShelf;

