import React from 'react';
import { Icon } from '@iconify/react';
import ShelfBookSlot from './ShelfBookSlot';

// Golden Shelf Assets
import goldenShelfBase from '../../../../assets/Bookshelf/golden_shelf/base.png';
import goldenShelfPlank from '../../../../assets/Bookshelf/golden_shelf/shelf.png';
import goldenShelfLight from '../../../../assets/Bookshelf/golden_shelf/light.png';
import goldenShelfDecor from '../../../../assets/Bookshelf/golden_shelf/decor.png';
import goldenShelfPlant from '../../../../assets/Bookshelf/golden_shelf/plant.png';
import PullRopeSwitch from './PullRopeSwitch';

// ============================================================================
// MANUAL PERCENTAGE ADJUSTMENT CONFIGURATION FOR GOLDEN SHELF
// Coupled directly to the shelf plank wrapper (1848 / 855 aspect ratio)
// Adjust percentages directly here for both Non-Full View (normal) and Full View (fullView)
// ============================================================================
export const GOLDEN_SHELF_CONFIG = {
  // Non-Full View (Default Inline Shelf Screen)
  normal: {
    bottom: '71.8%',      // Resting baseline flush on the wooden shelf plank
    portraitWidth: '11.17%',
    landscapeWidth: '14.89%',
    squareWidth: '12.77%',
    // Individual book centers under each spotlight (relative to plank wrapper)
    slots: {
      0: { center: '13.72%' }, // Book 1 (Spotlight 1)
      1: { center: '29.57%' }, // Book 2 (Spotlight 2)
      2: { center: '43.72%' }, // Book 3 (Spotlight 3)
      3: { center: '58.51%' }, // Book 4 (Spotlight 4)
    }
  },

  // Full View (Fullscreen Mode) - Coupled to shelf plank baseline
  fullView: {
    bottom: '71.8%',
    portraitWidth: '11.17%',
    landscapeWidth: '14.89%',
    squareWidth: '12.77%',
    slots: {
      0: { center: '13.72%' },
      1: { center: '29.57%' },
      2: { center: '43.72%' },
      3: { center: '58.51%' },
    }
  }
};

const GoldenShelf = ({
  filteredBooks,
  decors,
  setDecors,
  showLightSwitch = true,
  lightOpacity = 100,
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
      {/* 1. Base Credenza along the bottom */}
      <div
        className="absolute left-0 w-full pointer-events-none z-10"
        style={{
          bottom: 0,
          height: '14.8%'
        }}
      >
        <img
          src={goldenShelfBase}
          alt="Base Credenza"
          className="w-full h-full block object-fill"
        />
      </div>

      {/* 1b. Wall Light Switch in top-right - Clickable to toggle lights on/off; hidden/disabled when toggle is off */}
      {showLightSwitch && (
        <PullRopeSwitch
          variant="golden"
          isOn={Boolean(decors?.lights)}
          onToggle={() => {
            if (typeof setDecors === 'function') {
              setDecors(prev => ({ ...prev, lights: !prev.lights }));
            }
          }}
          right="5.2%"
          top="0%"
          ropeLength={isFs ? 92 : 76}
          zIndex={15}
        />
      )}

      {/* 2. Top Spotlight Beam / Fixture */}
      <div
        className="absolute pointer-events-none z-15"
        style={{
          left: '18.0%',
          top: '14.0%',
          width: '80.0%'
        }}
      >
        <img
          src={goldenShelfLight}
          alt="Lights"
          className="w-full h-auto block drop-shadow-md relative z-20"
          style={{
            filter: decors.lights
              ? (selectedLightTheme === 'light1'
                ? 'brightness(1.15) contrast(1.02)'
                : selectedLightTheme === 'light2'
                  ? 'brightness(1.20) contrast(1.02)'
                  : 'brightness(1.10) contrast(1.02)')
              : 'none'
          }}
        />

        {/* Realistic Studio Spotlight Wall-Wash Beams: true V-shaped conical downlight from each recessed puck */}
        {decors.lights !== false && (() => {
          const lightPalette = {
            light1: {
              outerEdge: 'rgba(252, 211, 110, 0.22)',
              outerMid: 'rgba(253, 224, 130, 0.42)',
              coneEdge: 'rgba(252, 211, 110, 0.34)',
              coneCore: 'rgba(255, 248, 220, 0.68)',
              hotspot: 'rgba(255, 252, 235, 0.85)',
              hotspotMid: 'rgba(253, 224, 138, 0.38)',
            },
            light2: {
              outerEdge: 'rgba(226, 232, 240, 0.20)',
              outerMid: 'rgba(255, 255, 255, 0.40)',
              coneEdge: 'rgba(241, 245, 249, 0.32)',
              coneCore: 'rgba(255, 255, 255, 0.70)',
              hotspot: 'rgba(255, 255, 255, 0.90)',
              hotspotMid: 'rgba(248, 250, 252, 0.40)',
            },
            light3: {
              outerEdge: 'rgba(147, 197, 253, 0.20)',
              outerMid: 'rgba(186, 230, 253, 0.40)',
              coneEdge: 'rgba(186, 230, 253, 0.32)',
              coneCore: 'rgba(240, 249, 255, 0.68)',
              hotspot: 'rgba(248, 252, 255, 0.88)',
              hotspotMid: 'rgba(191, 219, 254, 0.38)',
            },
          }[selectedLightTheme] || {
            outerEdge: 'rgba(147, 197, 253, 0.20)',
            outerMid: 'rgba(186, 230, 253, 0.40)',
            coneEdge: 'rgba(186, 230, 253, 0.32)',
            coneCore: 'rgba(240, 249, 255, 0.68)',
            hotspot: 'rgba(248, 252, 255, 0.88)',
            hotspotMid: 'rgba(191, 219, 254, 0.38)',
          };

          const verticalFadeMask =
            'linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.88) 22%, rgba(0, 0, 0, 0.50) 58%, rgba(0, 0, 0, 0.14) 84%, transparent 100%)';

          return (
            <div
              className="absolute inset-0 pointer-events-none z-[21] transition-opacity duration-150"
              style={{
                opacity: (Number(lightOpacity ?? 100) / 100)
              }}
            >
              {[
                { center: '9.17%' },
                { center: '27.75%' },
                { center: '44.50%' },
                { center: '62.85%' }
              ].map(({ center }, beamIdx) => (
                <React.Fragment key={`golden-beam-${beamIdx}`}>
                  {/* 1. Outer Soft V-Cone (±21° flare, unclipped inside 34%-wide box) */}
                  <div
                    className="absolute pointer-events-none -translate-x-1/2 transition-all duration-300"
                    style={{
                      left: center,
                      top: '12.1%',
                      width: '34%',
                      height: '95%',
                      background: `conic-gradient(from 159deg at 50% -6%, transparent 0deg, ${lightPalette.outerEdge} 9deg, ${lightPalette.outerMid} 21deg, ${lightPalette.outerEdge} 33deg, transparent 42deg)`,
                      maskImage: verticalFadeMask,
                      WebkitMaskImage: verticalFadeMask,
                      filter: 'blur(0.55vw)',
                      mixBlendMode: 'screen'
                    }}
                  />

                  {/* 2. Defined Inner V-Shape Spotlight Beam (±14° crisp cone widening downward) */}
                  <div
                    className="absolute pointer-events-none -translate-x-1/2 transition-all duration-300"
                    style={{
                      left: center,
                      top: '12.1%',
                      width: '26%',
                      height: '90%',
                      background: `conic-gradient(from 166deg at 50% -7%, transparent 0deg, ${lightPalette.coneEdge} 6deg, ${lightPalette.coneCore} 14deg, ${lightPalette.coneEdge} 22deg, transparent 28deg)`,
                      maskImage: verticalFadeMask,
                      WebkitMaskImage: verticalFadeMask,
                      filter: 'blur(0.28vw)',
                      mixBlendMode: 'screen'
                    }}
                  />

                  {/* 3. Narrow V-Apex Hotspot right beneath the recessed puck */}
                  <div
                    className="absolute pointer-events-none -translate-x-1/2 transition-all duration-300"
                    style={{
                      left: center,
                      top: '12.0%',
                      width: '12%',
                      height: '32%',
                      background: `conic-gradient(from 165deg at 50% -14%, transparent 0deg, ${lightPalette.hotspotMid} 7deg, ${lightPalette.hotspot} 15deg, ${lightPalette.hotspotMid} 23deg, transparent 30deg)`,
                      maskImage: verticalFadeMask,
                      WebkitMaskImage: verticalFadeMask,
                      filter: 'blur(0.22vw)',
                      mixBlendMode: 'screen'
                    }}
                  />
                </React.Fragment>
              ))}
            </div>
          );
        })()}
      </div>

      {/* 3 & 6. Main Center Shelf Plank with Coupled Books (1848 / 855 aspect ratio) */}
      {(() => {
        const modeKey = isFs ? 'fullView' : 'normal';
        const cfg = GOLDEN_SHELF_CONFIG[modeKey];
        const isAnySlotActive = [0, 1, 2, 3].some((slotIdx) => (
          (hoveredInfoId && (hoveredInfoId.includes(`golden-${slotIdx}`) || hoveredInfoId.includes(`fs-golden-${slotIdx}`))) ||
          (openMenuId && (openMenuId.includes(`golden-${slotIdx}`) || openMenuId.includes(`fs-golden-${slotIdx}`)))
        ));

        return (
          <div
            className={`absolute pointer-events-none ${isAnySlotActive ? 'z-[100]' : 'z-20'}`}
            style={{
              left: '12.5%',
              top: '40.1%',
              width: '94.0%',
              aspectRatio: '1848 / 855'
            }}
          >
            <img
              src={goldenShelfPlank}
              alt="Golden Shelf Plank"
              className="w-full h-full block drop-shadow-md pointer-events-none"
            />

            {/* 4 Books Placed Side-by-Side resting flush on the plank baseline */}
            {[0, 1, 2, 3].map((slotIdx) => {
              const slotCfg = cfg.slots[slotIdx] || { center: '13.72%' };
              const book = filteredBooks && filteredBooks[slotIdx];
              const isSlotActive = (hoveredInfoId && (hoveredInfoId.includes(`golden-${slotIdx}`) || hoveredInfoId.includes(`fs-golden-${slotIdx}`))) ||
                (openMenuId && (openMenuId.includes(`golden-${slotIdx}`) || openMenuId.includes(`fs-golden-${slotIdx}`)));

              if (!book) {
                return (
                  <div
                    key={`golden-empty-${slotIdx}`}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, slotIdx)}
                    className="absolute pointer-events-auto -translate-x-1/2 flex flex-col justify-end items-center z-10"
                    style={{
                      left: slotCfg.center,
                      bottom: cfg.bottom,
                      width: cfg.portraitWidth
                    }}
                  >
                    <div
                      onClick={() => {
                        setSelectedBookIdsToAdd([]);
                        setAddBookSearch('');
                        setShowAddBookModal(true);
                      }}
                      className="w-full aspect-[1/1.42] rounded-[0.35vw] border border-dashed border-white/60 hover:border-white transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer group bg-white/10 hover:bg-white/15 backdrop-blur-[1px] shadow-sm"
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
                );
              }

              return (
                <div
                  key={book.v_id || `golden-book-${slotIdx}`}
                  className={`absolute pointer-events-auto -translate-x-1/2 flex flex-col justify-end items-center ${
                    isSlotActive ? 'z-[100]' : 'z-20'
                  }`}
                  style={{
                    left: slotCfg.center,
                    bottom: cfg.bottom,
                    width: cfg.landscapeWidth
                  }}
                >
                  <ShelfBookSlot
                    book={book}
                    bookIndex={slotIdx}
                    bIdx={slotIdx}
                    tooltipPlacement={slotIdx >= 2 ? 'left' : 'right'}
                    shelfKey={isFs ? `fs-golden-${slotIdx}` : `golden-${slotIdx}`}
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
                    landscapeWidth="100%"
                    portraitWidth="75%"
                    squareWidth="85%"
                  />
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* 4. Plant sitting on the shelf plank */}
      {decors.plant !== false && (
        <div
          className="absolute pointer-events-none z-25"
          style={{
            left: '72.5%',
            top: '41.2%',
            width: '13.5%'
          }}
        >
          <img
            src={goldenShelfPlant}
            alt="Hanging Plant"
            className="w-full h-auto block drop-shadow-md"
          />
        </div>
      )}

      {/* 5. Decor (Ceramic vase & books) sitting firmly landed on bottom base credenza tabletop */}
      {decors.decor !== false && (
        <div
          className="absolute pointer-events-none z-20"
          style={{
            left: '1.2%',
            bottom: '12.2%',
            width: '12.0%'
          }}
        >
          <img
            src={goldenShelfDecor}
            alt="Decor"
            className="w-full h-auto block drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]"
          />
        </div>
      )}
    </>
  );
};

export default GoldenShelf;
