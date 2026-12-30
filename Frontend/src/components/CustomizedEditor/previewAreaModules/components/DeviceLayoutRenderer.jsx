import React, { useEffect } from 'react';
import MobileFrame from '../../MobileFrame';
import MobileLayoutRenderer from '../../Mobile/MobileLayoutRenderer';
import Grid1Layout from '../../Layouts/Grid1Layout';
import Grid2Layout from '../../Layouts/Grid2Layout';
import Grid3Layout from '../../Layouts/Grid3Layout';
import Grid4Layout from '../../Layouts/Grid4Layout';
import Grid5Layout from '../../Layouts/Grid5Layout';
import Grid6Layout from '../../Layouts/Grid6Layout';
import Grid7Layout from '../../Layouts/Grid7Layout';
import Grid8Layout from '../../Layouts/Grid8Layout';
import TabletLayout1 from '../../Tablet/TabletLayouts/TabletLayout1';
import TabletLayout2 from '../../Tablet/TabletLayouts/TabletLayout2';
import TabletLayout3 from '../../Tablet/TabletLayouts/TabletLayout3';
import TabletLayout4 from '../../Tablet/TabletLayouts/TabletLayout4';
import TabletLayout5 from '../../Tablet/TabletLayouts/TabletLayout5';
import TabletLayout6 from '../../Tablet/TabletLayouts/TabletLayout6';
import TabletLayout7 from '../../Tablet/TabletLayouts/TabletLayout7';
import TabletLayout8 from '../../Tablet/TabletLayouts/TabletLayout8';
import TurnJsBookRenderer from './TurnJsBookRenderer';

const DESKTOP_LAYOUT_REGISTRY = {
  1: Grid1Layout,
  2: Grid2Layout,
  3: Grid3Layout,
  4: Grid4Layout,
  5: Grid5Layout,
  6: Grid6Layout,
  7: Grid7Layout,
  8: Grid8Layout,
};

const TABLET_LAYOUT_REGISTRY = {
  1: TabletLayout1,
  2: TabletLayout2,
  3: TabletLayout3,
  4: TabletLayout4,
  5: TabletLayout5,
  6: TabletLayout6,
  7: TabletLayout7,
  8: TabletLayout8,
};

const DeviceLayoutRenderer = ({
  activeDevice,
  isPublishedPreview,
  isPhysicalTablet,
  isPhysicalMobile,
  backgroundLayers,
  screenRef,
  commonLayoutProps,
  bookRendererProps,
  currentBookmarks,
  currentNotes,
  isLandscape,
  activeLayout,
  deviceStyles,
  renderSharedOverlays,
  layout1Bookmarks, layout1Notes,
  layout2Bookmarks, layout2Notes,
  layout3Bookmarks, layout3Notes,
  layout4Bookmarks, layout4Notes,
  layout5Bookmarks, layout5Notes,
  layout6Bookmarks, layout6Notes,
  layout7Bookmarks, layout7Notes,
  layout8Bookmarks, layout8Notes,
  setShowAddNotesPopupMemo,
  setShowAddBookmarkPopupMemo,
  setShowViewBookmarkPopup,
  setShowProfilePopup,
  showProfilePopup,
  setShowGalleryPopupMemo,
  showGalleryPopup,
  showExportPopup,
  showSoundPopup,
  setShowSoundPopupMemo,
  showSharePopup,
  showBookmarkMenu,
  setShowBookmarkMenuMemo,
  showMoreMenu,
  setShowMoreMenuMemo,
  showNotesMenu,
  setShowNotesMenuMemo,
  getScreenWrapperStyle: customGetScreenWrapperStyle
}) => {
  const {
    settings,
    bookName,
    hideHeader,
    searchQuery,
    setSearchQuery,
    handleQuickSearch,
    logoSettings,
    logoObjectFit,
    logoCropStyle,
    onPageClick,
    currentPage,
    pages,
    bookRef,
    showThumbnailBar,
    setShowThumbnailBarMemo,
    showTOC,
    setShowTOCMemo,
    setShowSoundPopup,
    setShowNotesViewerMemo,
    showViewBookmarkPopup,
    isAutoFlipping,
    setIsPlaying,
    currentZoom,
    setCurrentZoom,
    handleZoomIn,
    handleZoomOut,
    resetZoom,
    maxZoom,
    twoClickToZoom,
    zoomPan,
    setZoomPan,
    handleDownload,
    currentBook,
    isSinglePage,
    offset,
    backgroundSettings,
    layoutBackgroundSettings = backgroundSettings,
    backgroundStyle,
    layoutBackgroundStyle = backgroundStyle,
    isMuted,
    onToggleAudio,
    handleToggleAudio = onToggleAudio,
    isSidebarOpen,
    isFullscreen,
    isMobileLandscape,
    setShowTOC,
    setShowExportPopup,
    handleFullScreen,
    onAddNote,
    onDeleteBookmark,
    onUpdateBookmark,
    profileSettings,
    handleShare,
    onAddBookmark,
    onClose,
    layoutColors,
    notes
  } = commonLayoutProps || {};

  const getScreenWrapperStyle = () => {
    if (customGetScreenWrapperStyle) return customGetScreenWrapperStyle();
    if (activeDevice === 'Desktop') return { width: '100%', height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' };
    if (activeDevice === 'Tablet' && !isPublishedPreview && !isPhysicalTablet) return {
      position: 'absolute',
      top: '7.48%',
      bottom: '5.97%',
      left: '3.2%',
      right: '4.54%',
      borderRadius: 'min(14px, 1.3cqw)',
      backgroundColor: '#ffffff',
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      containerType: 'size',
      transform: 'translateZ(0)'
    };
    return {
      width: '100%',
      height: '100%',
      position: 'relative',
      display: 'flex',
      flexDirection: 'column',
      flex: 1,
      overflow: 'hidden',
      ...(activeDevice === 'Tablet' ? { containerType: 'size' } : {}),
      transform: 'translateZ(0)'
    };
  };

  useEffect(() => {
    if (activeDevice !== 'Tablet' && activeDevice !== 'Mobile') return;
    const container = screenRef?.current;
    if (!container) return;

    let lastWheelTime = 0;
    const handleWheel = (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.deltaY < 0) handleZoomIn?.();
        else if (e.deltaY > 0) handleZoomOut?.();
        return;
      }

      if (!settings?.navigation?.mouseWheel) return;

      if (
        e.target.closest?.(
          '.overflow-y-auto, .overflow-x-auto, .overflow-auto, .thumbnail-bar, .thumbnail-bar-container, .no-scrollbar, [data-scrollable="true"], [data-radial-wheel="true"], input, textarea, select'
        )
      ) {
        return;
      }

      if (Math.abs(e.deltaY) < 4) return;

      e.preventDefault();
      e.stopPropagation();

      const now = Date.now();
      if (now - lastWheelTime < 400 || bookRef?.current?.pageFlip?.()?.isAnimating?.()) {
        return;
      }
      lastWheelTime = now;

      if (e.deltaY > 0) {
        bookRef?.current?.pageFlip?.()?.flipNext?.();
      } else if (e.deltaY < 0) {
        bookRef?.current?.pageFlip?.()?.flipPrev?.();
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheel);
    };
  }, [
    activeDevice,
    activeLayout,
    isPhysicalTablet,
    isPhysicalMobile,
    isLandscape,
    isPublishedPreview,
    screenRef,
    bookRef,
    settings?.navigation?.mouseWheel,
    handleZoomIn,
    handleZoomOut,
  ]);

  const layoutNum = Number(activeLayout) || 1;
  const isTabletDevice = activeDevice === 'Tablet';
  const ActiveLayoutComponent = isTabletDevice
    ? (TABLET_LAYOUT_REGISTRY[layoutNum] || TabletLayout1)
    : (DESKTOP_LAYOUT_REGISTRY[layoutNum] || Grid1Layout);

  const bookmarksByLayout = {
    1: layout1Bookmarks,
    2: layout2Bookmarks,
    3: layout3Bookmarks,
    4: layout4Bookmarks,
    5: layout5Bookmarks,
    6: layout6Bookmarks,
    7: layout7Bookmarks,
    8: layout8Bookmarks,
  };

  const notesByLayout = {
    1: isTabletDevice ? layout1Notes : notes,
    2: layout2Notes,
    3: layout3Notes,
    4: layout4Notes,
    5: layout5Notes,
    6: layout6Notes,
    7: layout7Notes,
    8: layout8Notes,
  };

  const activeBookmarks = bookmarksByLayout[layoutNum] || layout1Bookmarks;
  const activeNotes = notesByLayout[layoutNum] || layout1Notes;
  const resolvedSetShowSoundPopup = setShowSoundPopupMemo || setShowSoundPopup;

  return (
    <>
      {activeDevice === 'Mobile' ? (
        (() => {
          const mobileContent = (
            <div ref={screenRef} className="w-full h-full relative overflow-hidden" style={{ backgroundColor: '#ffffff' }}>
              {backgroundLayers}

              <style>{`
                #preview-area-root .flipbook-magazine-wrapper {
                  transition: translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.45s cubic-bezier(0.25, 1, 0.5, 1) !important;
                }
              `}</style>

              <MobileLayoutRenderer
                {...commonLayoutProps}
                bookmarks={currentBookmarks}
                notes={currentNotes}
              >
                <TurnJsBookRenderer
                  {...bookRendererProps}
                  bookmarks={currentBookmarks}
                  bookmarkSpacing={5}
                  singlePage={true}
                />
              </MobileLayoutRenderer>

              {renderSharedOverlays()}
            </div>
          );

          return isPhysicalMobile ? mobileContent : (
            <MobileFrame isLandscape={isLandscape} hideHomeIndicator={layoutNum === 1 || layoutNum === 2 || layoutNum === 6 || layoutNum === 7 || (layoutNum === 3 && !isLandscape)}>
              {mobileContent}
            </MobileFrame>
          );
        })()
      ) : (() => {
        const isTabletMockup = activeDevice === 'Tablet' && !isPhysicalTablet;
        const frameContent = (
          <div style={{ ...(isTabletMockup ? deviceStyles.Tablet : deviceStyles.Desktop), zIndex: 10 }} className="relative">
            {/* Floor shadow effect for Tablet bottom (using the style of the SVG) */}
            {isTabletMockup && (
              <svg
                viewBox="0 0 1000 100"
                preserveAspectRatio="none"
                className="absolute left-1/2 -translate-x-1/2 z-[-1] pointer-events-none opacity-60 -bottom-[4.5%] w-[92%] h-[5.5%]"
              >
                <defs>
                  <radialGradient id="tablet-floor-shadow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="rgba(0,0,0,0.7)" />
                    <stop offset="40%" stopColor="rgba(0,0,0,0.4)" />
                    <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                  </radialGradient>
                </defs>
                <ellipse cx="500" cy="50" rx="490" ry="45" fill="url(#tablet-floor-shadow)" />
              </svg>
            )}
            <div ref={screenRef} id="device-screen-container" style={getScreenWrapperStyle()} className="relative overflow-hidden">
              {backgroundLayers}

              <style>{`
                #preview-area-root .flipbook-magazine-wrapper {
                  transition: translate 0.85s cubic-bezier(0.45, 0, 0.2, 1), transform 0.45s cubic-bezier(0.25, 1, 0.5, 1) !important;
                }
              `}</style>

              <ActiveLayoutComponent
                {...commonLayoutProps}
                settings={settings}
                bookName={bookName}
                activeLayout={activeLayout}
                hideHeader={hideHeader}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                handleQuickSearch={handleQuickSearch}
                logoSettings={logoSettings}
                logoObjectFit={logoObjectFit}
                logoCropStyle={logoCropStyle}
                onPageClick={onPageClick}
                currentPage={currentPage ?? 0}
                pages={pages}
                pagesCount={pages?.length || 0}
                bookRef={bookRef}
                showBookmarkMenu={showBookmarkMenu}
                setShowBookmarkMenuMemo={setShowBookmarkMenuMemo}
                showMoreMenu={showMoreMenu}
                setShowMoreMenuMemo={setShowMoreMenuMemo}
                showThumbnailBar={showThumbnailBar}
                setShowThumbnailBarMemo={setShowThumbnailBarMemo}
                showTOC={showTOC}
                setShowTOCMemo={setShowTOCMemo || setShowTOC}
                showNotesMenu={showNotesMenu}
                setShowNotesMenuMemo={setShowNotesMenuMemo}
                setShowAddNotesPopupMemo={setShowAddNotesPopupMemo}
                setShowNotesViewerMemo={setShowNotesViewerMemo}
                setShowAddBookmarkPopupMemo={setShowAddBookmarkPopupMemo}
                setShowViewBookmarkPopup={setShowViewBookmarkPopup}
                showViewBookmarkPopup={showViewBookmarkPopup}
                setShowProfilePopup={setShowProfilePopup}
                setShowProfilePopupMemo={setShowProfilePopup}
                showProfilePopup={showProfilePopup}
                setShowGalleryPopupMemo={setShowGalleryPopupMemo}
                showGalleryPopup={showGalleryPopup}
                showSoundPopup={showSoundPopup}
                setShowSoundPopupMemo={resolvedSetShowSoundPopup}
                showSharePopup={showSharePopup}
                showExportPopup={showExportPopup}
                setShowExportPopupMemo={setShowExportPopup}
                setIsPlaying={setIsPlaying}
                isAutoFlipping={isAutoFlipping}
                currentBook={currentBook}
                currentZoom={currentZoom}
                setCurrentZoom={setCurrentZoom}
                handleZoomIn={handleZoomIn}
                handleZoomOut={handleZoomOut}
                resetZoom={resetZoom}
                maxZoom={maxZoom}
                twoClickToZoom={twoClickToZoom}
                zoomPan={zoomPan}
                setZoomPan={setZoomPan}
                handleFullScreen={handleFullScreen}
                handleShare={handleShare}
                handleDownload={handleDownload}
                offset={isSinglePage ? 0 : offset}
                bookmarks={activeBookmarks}
                notes={activeNotes}
                onAddNote={onAddNote}
                onAddBookmark={onAddBookmark}
                onDeleteBookmark={onDeleteBookmark}
                onUpdateBookmark={onUpdateBookmark}
                profileSettings={profileSettings}
                backgroundSettings={layoutBackgroundSettings}
                backgroundStyle={layoutBackgroundStyle}
                isMuted={isMuted}
                onToggleAudio={handleToggleAudio}
                isSidebarOpen={isSidebarOpen}
                isFullscreen={isFullscreen}
                isTablet={isTabletDevice}
                isMobile={activeDevice === 'Mobile'}
                isLandscape={isLandscape}
                isMobileLandscape={isMobileLandscape}
                layoutColors={layoutColors}
                isEditor={!onClose}
              >
                <TurnJsBookRenderer
                  {...bookRendererProps}
                  bookmarks={activeBookmarks}
                  bookmarkSpacing={5}
                />
              </ActiveLayoutComponent>

              {renderSharedOverlays()}
            </div>
          </div>
        );

        if (isTabletMockup) {
          return (
            <div
              className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden"
              style={{ containerType: 'size' }}
            >
              {frameContent}
            </div>
          );
        }
        return frameContent;
      })()}
    </>
  );
};

export default DeviceLayoutRenderer;
