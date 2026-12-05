import React from 'react';
import MobileFrame from '../../MobileFrame';
import MobileLayoutRenderer from '../../Mobile/MobileLayoutRenderer';
import Grid1Layout from '../../Layouts/Grid1Layout';
import TabletLayout1 from '../../Tablet/TabletLayouts/TabletLayout1';
import TurnJsBookRenderer from './TurnJsBookRenderer';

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
  isTablet,
  deviceStyles,
  layout1Bookmarks,
  layout1Notes,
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
    isMobile,
    isMobileLandscape,
    handleFullScreen,
    handleShare,
    layoutColors,
    notes
  } = commonLayoutProps || {};

  const getScreenWrapperStyle = () => {
    if (customGetScreenWrapperStyle) return customGetScreenWrapperStyle();
    if (activeDevice === 'Desktop') return { width: '100%', height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' };
    if (activeDevice === 'Tablet' && !isPublishedPreview && !isPhysicalTablet) return {
      position: 'absolute',
      top: '7.4%',
      bottom: '5.9%',
      left: '3.14%',
      right: '4.48%',
      borderRadius: '14px',
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      transform: 'translateZ(0)'
    };
    return { width: '100%', height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', transform: 'translateZ(0)' };
  };

  return (
    <>
      {activeDevice === 'Mobile' ? (
        (() => {
          const mobileContent = (
            <div ref={screenRef} className="w-full h-full relative overflow-hidden" style={{ backgroundColor: commonLayoutProps?.backgroundSettings?.color || 'transparent' }}>
              {backgroundLayers}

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
            </div>
          );

          return isPhysicalMobile ? mobileContent : (
            <MobileFrame isLandscape={isLandscape} hideHomeIndicator={true}>
              {mobileContent}
            </MobileFrame>
          );
        })()
      ) : (
        <div style={{ ...((activeDevice === 'Tablet' && !isPhysicalTablet) ? deviceStyles.Tablet : deviceStyles.Desktop), zIndex: 10 }} className="relative">
          {activeDevice === 'Tablet' && !isPhysicalTablet && (
            <svg
              viewBox="0 0 1000 100"
              preserveAspectRatio="none"
              className="absolute left-1/2 -translate-x-1/2 z-[-1] pointer-events-none opacity-60 -bottom-[6%] w-[94%] h-[7%]"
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

            {activeDevice === 'Tablet' ? (
              <TabletLayout1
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
                currentPage={currentPage}
                pages={pages}
                notes={layout1Notes}
                bookRef={bookRef}
                showBookmarkMenu={showBookmarkMenu}
                setShowBookmarkMenuMemo={setShowBookmarkMenuMemo}
                showMoreMenu={showMoreMenu}
                setShowMoreMenuMemo={setShowMoreMenuMemo}
                showThumbnailBar={showThumbnailBar}
                setShowThumbnailBarMemo={setShowThumbnailBarMemo}
                showTOC={showTOC}
                setShowTOCMemo={setShowTOCMemo}
                showSoundPopup={showSoundPopup}
                setShowSoundPopupMemo={setShowSoundPopup}
                showProfilePopup={showProfilePopup}
                setShowProfilePopupMemo={setShowProfilePopup}
                showGalleryPopup={showGalleryPopup}
                setShowGalleryPopupMemo={setShowGalleryPopupMemo}
                isAutoFlipping={isAutoFlipping}
                setIsPlaying={setIsPlaying}
                setShowAddNotesPopupMemo={setShowAddNotesPopupMemo}
                setShowNotesViewerMemo={setShowNotesViewerMemo}
                setShowAddBookmarkPopupMemo={setShowAddBookmarkPopupMemo}
                setShowViewBookmarkPopup={setShowViewBookmarkPopup}
                showViewBookmarkPopup={showViewBookmarkPopup}
                setShowProfilePopup={setShowProfilePopup}
                currentZoom={currentZoom}
                setCurrentZoom={setCurrentZoom}
                handleZoomIn={handleZoomIn}
                handleZoomOut={handleZoomOut}
                resetZoom={resetZoom}
                maxZoom={maxZoom}
                twoClickToZoom={twoClickToZoom}
                zoomPan={zoomPan}
                setZoomPan={setZoomPan}
                handleDownload={handleDownload}
                currentBook={currentBook}
                offset={isSinglePage ? 0 : offset}
                backgroundSettings={layoutBackgroundSettings}
                backgroundStyle={layoutBackgroundStyle}
                isMuted={isMuted}
                onToggleAudio={handleToggleAudio}
                isSidebarOpen={isSidebarOpen}
                isFullscreen={isFullscreen}
                isTablet={isTablet}
                isMobile={isMobile}
                isLandscape={isLandscape}
                isMobileLandscape={isMobileLandscape}
                layoutColors={layoutColors}
              >
                <TurnJsBookRenderer
                  {...bookRendererProps}
                  bookmarks={layout1Bookmarks}
                  bookmarkSpacing={5}
                />
              </TabletLayout1>
            ) : (
              <Grid1Layout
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
                bookRef={bookRef}
                showSoundPopup={showSoundPopup}
                setShowSoundPopupMemo={setShowSoundPopupMemo}
                backgroundSettings={layoutBackgroundSettings}
                backgroundStyle={layoutBackgroundStyle}
                isMuted={isMuted}
                onToggleAudio={handleToggleAudio}
                setShowGalleryPopupMemo={setShowGalleryPopupMemo}
                showGalleryPopup={showGalleryPopup}
                showSharePopup={showSharePopup}
                showExportPopup={showExportPopup}
                isSidebarOpen={isSidebarOpen}
                isMobile={activeDevice === 'Mobile'}
                isLandscape={isLandscape}
                isMobileLandscape={isMobileLandscape}
                notes={notes}
                showBookmarkMenu={showBookmarkMenu}
                setShowBookmarkMenuMemo={setShowBookmarkMenuMemo}
                showMoreMenu={showMoreMenu}
                setShowMoreMenuMemo={setShowMoreMenuMemo}
                showThumbnailBar={showThumbnailBar}
                setShowThumbnailBarMemo={setShowThumbnailBarMemo}
                showTOC={showTOC}
                setShowTOCMemo={setShowTOCMemo}
                setShowAddNotesPopupMemo={setShowAddNotesPopupMemo}
                setShowNotesViewerMemo={setShowNotesViewerMemo}
                setShowNotesMenuMemo={setShowNotesMenuMemo}
                showNotesMenu={showNotesMenu}
                setShowAddBookmarkPopupMemo={setShowAddBookmarkPopupMemo}
                setShowViewBookmarkPopup={setShowViewBookmarkPopup}
                showViewBookmarkPopup={showViewBookmarkPopup}
                setShowProfilePopup={setShowProfilePopup}
                showProfilePopup={showProfilePopup}
                setIsPlaying={setIsPlaying}
                isAutoFlipping={isAutoFlipping}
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
                bookmarks={layout1Bookmarks}
                isFullscreen={isFullscreen}
                layoutColors={layoutColors}
              >
                <TurnJsBookRenderer
                  {...bookRendererProps}
                  bookmarks={layout1Bookmarks}
                  bookmarkSpacing={5}
                />
              </Grid1Layout>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default DeviceLayoutRenderer;
