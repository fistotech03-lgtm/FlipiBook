import React from 'react';
import { motion } from 'framer-motion';
import { Icon } from '@iconify/react';
import { X } from 'lucide-react';
import GalleryPopup from '../../popups/GalleryPopup';
import FlipbookSharePopup from '../../popups/FlipbookSharePopup';
import CreatorProfileModal from '../../../../pages/CreatorProfileModal';
import Sound from '../../popups/Sound';
import ExportModal from '../../../ExportModal';
import TableOfContentsPopup from '../../popups/TableOfContentsPopup';
import Interaction3DPreview from '../../../PageEditor/Interaction/3d/Interaction3DPreview';
import ShareModal from '../../../ShareModal';
import { useEntitlements } from '../../../../store/hooks';
import { getFeaturePlanAccess } from '../../../../utils/featureEntitlements';

// Fallback stubs for legacy unimported popups
const AddBookmarkPopup = ({ onClose }) => null;
const AddNotesPopup = ({ onClose }) => null;
const NotesViewerPopup = ({ onClose }) => null;
const ViewBookmarkPopup = ({ onClose }) => null;


const SharedOverlays = ({
  showGalleryPopup,
  setShowGalleryPopupMemo,
  galleryPopupSettings,
  activeDevice,
  isTablet,
  isMobile,
  isLandscape,
  showBookmarkMenu,
  setShowBookmarkMenu,
  setShowAddBookmarkPopupMemo,
  setShowViewBookmarkPopup,
  showNotesMenu,
  setShowNotesMenu,
  setShowAddNotesPopupMemo,
  setShowNotesViewerMemo,
  showMoreMenu,
  setShowMoreMenu,
  showSharePopup,
  setShowSharePopup,
  showExportPopup,
  setShowExportPopup,
  isAutoDownloadPDF = false,
  setIsAutoDownloadPDF,
  showProfilePopup,
  setShowProfilePopup,
  creatorProfileData,
  showSoundPopup,
  setShowSoundPopup,
  showTOC,
  setShowTOC,
  activeLayout,
  otherSetupSettings,
  onUpdateOtherSetup,
  isSidebarOpen,
  mobileIsMuted,
  setMobileIsMuted,
  isMuted,
  setIsMuted,
  mobileIsFlipMuted,
  setMobileIsFlipMuted,
  isFlipMuted,
  setIsFlipMuted,
  mobileFlipTrigger,
  flipTrigger,
  settings,
  onClose,
  isFullscreen,
  isLoading,
  onPageClick,
  layoutColors,
  getLayoutColor,
  getLayoutColorRgba,
  active3DModelUrl,
  setActive3DModelUrl,
  active3DModelVId,
  active3DModelHotspots,
  active3DModelConfig,
  showAddBookmarkPopup,
  setShowAddBookmarkPopup,
  showAddNotesPopup,
  setShowAddNotesPopup,
  showNotesViewer,
  setShowNotesViewer,
  showViewBookmarkPopup,
  currentPage,
  pages,
  onAddBookmark,
  onAddNote,
  onDeleteBookmark,
  onUpdateBookmark,
  bookmarks,
  notes,
  isMobileLandscape,
  vId,
  shareId,
  currentBook,
  countdown,
  leadFormSettings,
  onOpenLeadForm,
  watermarkSettings
}) => {
  const entitlements = useEntitlements();
  const featureAccess = getFeaturePlanAccess(entitlements);
  const canRemoveLayoutWatermark = featureAccess.canRemoveLayoutWatermark;
  return (
    <>
            {showGalleryPopup && (
                <GalleryPopup
                    onClose={() => setShowGalleryPopupMemo(false)}
                    settings={galleryPopupSettings}
                    isTablet={activeDevice === 'Tablet'}
                    isMobile={isMobile}
                />
            )}

            {/* Shared Overlays (Common for all layouts) */}
            {showBookmarkMenu && (
                <>
                    <div className="absolute inset-0 z-40 pointer-events-auto" onClick={() => setShowBookmarkMenu(false)} />
                    <div
                        className={`absolute ${isTablet ? 'bottom-[2.8vw] ' : 'bottom-[4.5vw]'} flex flex-col overflow-hidden shadow-[0_1vw_3vw_rgba(0,0,0,0.3)] z-50 animate-in fade-in slide-in-from-bottom-2 duration-200`}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            backgroundColor: getLayoutColorRgba('dropdown-bg', '87, 92, 156', '0.5'),
                            backdropFilter: 'blur(10px)',
                            right: `calc(7.5vw + ${settings.viewing.zoom ? '9.5vw' : '0vw'} + ${settings.shareExport.share || settings.shareExport.download || settings.viewing.fullScreen ? '9.8vw' : '0vw'})`,
                            width: isTablet ? '10vw' : 'auto',
                            minWidth: isTablet ? '0' : '10vw',
                            borderRadius: isTablet ? '0.8vw' : '1vw'
                        }}
                    >
                        <button
                            className={`flex items-center gap-[0.75vw] ${isTablet ? 'px-[0.8vw] py-[0.55vw]' : 'px-[1vw] py-[0.6vw]'} hover:bg-white/10 transition-colors text-left group`}
                            onClick={() => { setShowAddBookmarkPopupMemo(true); setShowBookmarkMenu(false); }}
                            style={{ color: getLayoutColor('dropdown-text', '#FFFFFF') }}
                        >
                            <Icon
                                icon="fluent:bookmark-add-24-filled"
                                className={`${isTablet ? 'w-[0.9vw] h-[0.9vw]' : 'w-[1.2vw] h-[1.2vw]'} group-hover:scale-110 transition-transform`}
                                style={{ color: getLayoutColor('dropdown-icon', '#FFFFFF') }}
                            />
                            <span className={`${isTablet ? 'text-[0.75vw]' : 'text-[0.85vw]'} font-semibold`}>Add Bookmark</span>
                        </button>
                        <div className="h-[1px] bg-white/10 w-full" />
                        <button
                            className={`flex items-center gap-[0.75vw] ${isTablet ? 'px-[0.8vw] py-[0.55vw]' : 'px-[1vw] py-[0.6vw]'} hover:bg-white/10 transition-colors text-left group`}
                            onClick={() => { setShowViewBookmarkPopup(true); setShowBookmarkMenu(false); }}
                            style={{ color: getLayoutColor('dropdown-text', '#FFFFFF') }}
                        >
                            <Icon
                                icon="lucide:view"
                                className={`${isTablet ? 'w-[0.9vw] h-[0.9vw]' : 'w-[1.2vw] h-[1.2vw]'} group-hover:scale-110 transition-transform`}
                                style={{ color: getLayoutColor('dropdown-icon', '#FFFFFF') }}
                            />
                            <span className={`${isTablet ? 'text-[0.75vw]' : 'text-[0.85vw]'} font-semibold`}>View Bookmark</span>
                        </button>
                    </div>
                </>
            )}

            {showAddBookmarkPopup && (
                <AddBookmarkPopup
                    onClose={() => setShowAddBookmarkPopup(false)}
                    currentPageIndex={currentPage}
                    totalPages={pages.length}
                    onAddBookmark={onAddBookmark}
                    isSidebarOpen={isSidebarOpen && activeLayout === 3}
                    isMobile={isMobile}
                    activeLayout={activeLayout}
                    isLandscape={isLandscape}
                    isMobileLandscape={isMobileLandscape}
                    bookmarkSettings={settings.navigation?.bookmarkSettings?.[activeLayout] || settings.navigation?.bookmarkSettings}
                    layoutColors={layoutColors?.[activeLayout]}
                />

            )}

            {showAddNotesPopup && (
                <AddNotesPopup
                    onClose={() => setShowAddNotesPopup(false)}
                    currentPageIndex={currentPage}
                    totalPages={pages.length}
                    onAddNote={onAddNote}
                    isSidebarOpen={isSidebarOpen && activeLayout === 3}
                    isMobile={isMobile}
                    activeLayout={activeLayout}
                    isLandscape={isLandscape}
                    isMobileLandscape={isMobileLandscape}
                    layoutColors={layoutColors?.[activeLayout]}
                />

            )}

            {showNotesViewer && (
                <NotesViewerPopup
                    onClose={() => setShowNotesViewer(false)}
                    notes={notes.filter(n => n.layoutId === activeLayout)}
                    isSidebarOpen={isSidebarOpen}
                    isTablet={isTablet}
                    isMobile={isMobile}
                    isLandscape={isLandscape}
                    isMobileLandscape={isMobileLandscape}
                    layoutColors={layoutColors?.[activeLayout]}
                    activeLayout={activeLayout}
                />

            )}

            {showViewBookmarkPopup && Number(activeLayout) !== 5 && (
                <ViewBookmarkPopup
                    onClose={() => setShowViewBookmarkPopup(false)}
                    bookmarks={bookmarks}
                    onDelete={onDeleteBookmark}
                    onUpdate={onUpdateBookmark}
                    onNavigate={(pageIndex) => {
                        onPageClick(pageIndex);
                        setShowViewBookmarkPopup(false);
                    }}
                    activeLayout={activeLayout}
                    isTablet={isTablet}
                    isMobile={isMobile}
                    isBigBars={settings.toolbar?.isBigBars}
                    layoutColors={layoutColors?.[activeLayout]}
                />

            )}

            {showProfilePopup && (
                <CreatorProfileModal
                    isOpen={showProfilePopup}
                    onClose={() => setShowProfilePopup(false)}
                    creator={creatorProfileData}
                    isPreview={true}
                    isMobile={isMobile}
                    isTablet={isTablet}
                    isSidebarOpen={isSidebarOpen}
                />
            )}

            <Sound
                isOpen={showSoundPopup}
                onClose={() => setShowSoundPopup(false)}
                activeLayout={activeLayout}
                otherSetupSettings={otherSetupSettings}
                onUpdateOtherSetup={onUpdateOtherSetup}
                isSidebarOpen={isSidebarOpen}
                isMuted={activeDevice === 'Mobile' ? mobileIsMuted : isMuted}
                setIsMuted={activeDevice === 'Mobile' ? setMobileIsMuted : setIsMuted}
                isFlipMuted={activeDevice === 'Mobile' ? mobileIsFlipMuted : isFlipMuted}
                setIsFlipMuted={activeDevice === 'Mobile' ? setMobileIsFlipMuted : setIsFlipMuted}
                flipTrigger={activeDevice === 'Mobile' ? mobileFlipTrigger : flipTrigger}
                settings={settings}
                isTablet={isTablet}
                isMobile={isMobile}
                isLandscape={isLandscape}
                isEditor={!onClose}
                isFullscreen={isFullscreen}
                isLoading={isLoading}
            />

            {showTOC && !((isMobile && !isLandscape) || [4, 5, 6].includes(Number(activeLayout))) && !isTablet && (
                <TableOfContentsPopup
                    onClose={() => setShowTOC(false)}
                    onNavigate={(pageIndex) => {
                        onPageClick(pageIndex);
                        setShowTOC(false);
                    }}
                    settings={settings.tocSettings}
                    addTextBelowIcons={settings?.toolbar?.addTextBelowIcons}
                    activeLayout={activeLayout}
                    isTablet={isTablet}
                    isMobile={isMobile}
                    isLandscape={isLandscape}
                    isSidebarOpen={isSidebarOpen}
                    isEditor={!onClose}
                    isFullscreen={isFullscreen}
                    layoutColors={layoutColors}
                />
            )}

            {showSharePopup && !isMobile && (
                <ShareModal
                    isOpen={showSharePopup}
                    onClose={() => setShowSharePopup(false)}
                    flipbookUrl={currentBook?.shareUrl}
                    flipbookThumbnail={currentBook?.thumbnail}
                    currentBook={currentBook}
                    activeLayout={activeLayout}
                    isMobileLayout={isMobile}
                    isAbsolutePosition={true}
                />
            )}

            {showExportPopup && (
                <ExportModal
                    isOpen={showExportPopup}
                    onClose={() => {
                        setShowExportPopup(false);
                        if (setIsAutoDownloadPDF) setIsAutoDownloadPDF(false);
                    }}
                    currentBook={currentBook}
                    pages={pages}
                    currentPageIndex={currentPage - 1}
                    isAbsolutePosition={true}
                    autoDownloadPDF={isAutoDownloadPDF}
                />
            )}


            {/* Visual Countdown Overlay - Positioned after layouts to stay on top */}
            {countdown !== null && (
                <div className="absolute inset-0 z-[1000] flex items-center justify-center pointer-events-none ">
                    <span
                        className="font-semibold text-[#E5E7EB] animate-pulse select-none drop-shadow-[0_1.2vw_1.2vw_rgba(0,0,0,0.5)]"
                        style={{ fontSize: isTablet ? '10vw' : '15vw' }}
                    >
                        {countdown}
                    </span>
                </div>
            )}

      {active3DModelUrl && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-0 z-[100000] bg-black/80 flex items-center justify-center p-2 md:p-[2vw]"
          onClick={() => setActive3DModelUrl(null)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative w-full h-full max-w-[96vw] md:max-w-[82vw] max-h-[82dvh] md:max-h-[82vh] bg-transparent flex flex-col overflow-visible pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute -top-3 right-2 md:top-[1.4vw] md:right-[1.4vw] z-50 flex gap-[1vw]">
              <button
                onClick={() => setActive3DModelUrl(null)}
                className="w-8 h-8 md:w-[2.5vw] md:h-[2.5vw] bg-white hover:bg-gray-100 rounded-full flex items-center justify-center shadow-md transition-colors cursor-pointer"
              >
                <Icon icon="lucide:x" className="w-4 h-4 md:w-[1.2vw] md:h-[1.2vw] text-gray-800" />
              </button>
            </div>
            <div className="flex-1 w-full h-full relative">
              <Interaction3DPreview
                isOpen={true}
                dataUrl={active3DModelUrl}
                vId={active3DModelVId}
                hotspots={active3DModelHotspots}
                {...(active3DModelConfig || {})}
              />
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Default Product Watermark (Powered_By_Flipibook.svg - Bottom Right across all layouts) */}
      {(() => {
        const canRemove = typeof onUpdateOtherSetup === 'function';
        if (otherSetupSettings?.hideProductWatermark === true && canRemoveLayoutWatermark) return null;

        const layoutNum = Number(activeLayout);
        const hasPageQuickAccess = settings?.navigation?.pageQuickAccess ?? true;
        const isBottomRightPageBoxLayout = (layoutNum === 2 || layoutNum === 6) && hasPageQuickAccess;
        const hasBrandingPlatformWm = Boolean(watermarkSettings?.platformWatermark?.src);

        let bottomClass = isTablet ? 'bottom-[4.5vw]' : (isMobile ? (layoutNum === 7 ? 'bottom-36' : layoutNum === 5 ? 'bottom-28' : [1, 2, 3, 4, 6, 8].includes(layoutNum) ? 'bottom-24' : 'bottom-16') : 'bottom-[4.5vw]');
        let bottomStyle;
        if (isBottomRightPageBoxLayout) {
          if (isTablet) {
            bottomClass = '';
            bottomStyle = hasBrandingPlatformWm ? '24%' : '17%';
          } else if (isMobile) {
            if (layoutNum === 2 && isMobileLandscape) {
              bottomClass = '';
              bottomStyle = hasBrandingPlatformWm ? 'calc(7vh + 6vw)' : 'calc(7vh + 2vw)';
            } else if (layoutNum === 6) {
              bottomClass = hasBrandingPlatformWm ? 'bottom-36' : 'bottom-24';
            }
          } else {
            bottomClass = '';
            bottomStyle = layoutNum === 6
              ? (hasBrandingPlatformWm ? 'calc(9.5vh + 7.5vw)' : 'calc(9.5vh + 2.8vw)')
              : (isFullscreen
                  ? (hasBrandingPlatformWm ? 'calc(10.5vh + 7.2vw)' : 'calc(10.5vh + 2.6vw)')
                  : (hasBrandingPlatformWm ? 'calc(8.5vh + 7.2vw)' : 'calc(8.5vh + 2.6vw)'));
          }
        } else if (hasBrandingPlatformWm) {
          bottomClass = '';
          bottomStyle = isTablet ? '9vw' : (isMobile ? (layoutNum === 7 ? '10.5rem' : layoutNum === 5 ? '8.5rem' : [1, 2, 3, 4, 6, 8].includes(layoutNum) ? '7.5rem' : '5.5rem') : '9vw');
        }
        const rightClass = isTablet ? 'right-[2vw]' : (isMobile ? 'right-4' : 'right-[2vw]');

        return (
          <div
            className={`group absolute z-[90] pointer-events-auto ${bottomClass} ${rightClass} select-none flex items-center`}
            style={bottomStyle ? { bottom: bottomStyle } : undefined}
          >
            <div className="relative inline-flex items-center">
              <img
                src="/Logo/Powered_By_Flipibook.svg"
                alt="Powered by FlipiBook"
                className={isMobile ? 'h-[24px] w-auto object-contain rounded-[6px]' : isTablet ? 'h-[2.2vw] w-auto object-contain rounded-[0.4vw]' : 'h-[2.4vw] max-w-[9.5vw] w-auto object-contain rounded-[0.45vw]'}
                draggable={false}
              />
              {canRemove && (
                <button
                  type="button"
                  title={canRemoveLayoutWatermark ? "Remove Powered by FlipiBook logo" : "Upgrade to Gold to remove FlipiBook watermark"}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!canRemoveLayoutWatermark) {
                      window.dispatchEvent(
                        new CustomEvent('entitlement-upgrade-prompt', {
                          detail: {
                            featureLabel: 'Remove Flipbook Watermark from Layout',
                            requiredPlan: 'Gold',
                            message: `Removing the FlipiBook watermark from layout is included on the Gold plan and above (current plan: ${entitlements?.planName || 'Free'}).`,
                          },
                        })
                      );
                      return;
                    }
                    onUpdateOtherSetup({
                      ...(otherSetupSettings || {}),
                      hideProductWatermark: true,
                    });
                  }}
                  className="opacity-0 group-hover:opacity-100 absolute -top-[0.45vw] -right-[0.45vw] w-[1.15vw] h-[1.15vw] min-w-[16px] min-h-[16px] rounded-full bg-white/95 hover:bg-red-500 text-gray-600 hover:text-white border border-gray-200 shadow-sm flex items-center justify-center transition-all duration-150 cursor-pointer"
                >
                  <X className="w-[0.7vw] h-[0.7vw] min-w-[10px] min-h-[10px]" strokeWidth={2.5} />
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Floating Canvas Watermark (Bottom Right) */}
      {(() => {
        const platformWm = watermarkSettings?.platformWatermark;
        if (!platformWm?.src) return null;

        const opacity = (platformWm?.opacity ?? 100) / 100;
        const layoutNum = Number(activeLayout);
        const hasPageQuickAccess = settings?.navigation?.pageQuickAccess ?? true;
        const isBottomRightPageBoxLayout = (layoutNum === 2 || layoutNum === 6) && hasPageQuickAccess;

        // In layouts with bottom bars or bottom-right page quick access, position safely above them
        let bottomClass = isTablet ? 'bottom-[4.5vw]' : (isMobile ? (layoutNum === 7 ? 'bottom-36' : layoutNum === 5 ? 'bottom-28' : [1, 2, 3, 4, 6, 8].includes(layoutNum) ? 'bottom-24' : 'bottom-16') : 'bottom-[4.5vw]');
        let bottomStyle;
        if (isBottomRightPageBoxLayout) {
          if (isTablet) {
            bottomClass = '';
            bottomStyle = '17%';
          } else if (isMobile) {
            if (layoutNum === 2 && isMobileLandscape) {
              bottomClass = '';
              bottomStyle = 'calc(7vh + 2vw)';
            } else if (layoutNum === 6) {
              bottomClass = 'bottom-24';
            }
          } else {
            bottomClass = '';
            bottomStyle = layoutNum === 6
              ? 'calc(9.5vh + 2.8vw)'
              : (isFullscreen ? 'calc(10.5vh + 2.6vw)' : 'calc(8.5vh + 2.6vw)');
          }
        }
        const rightClass = isTablet ? 'right-[2vw]' : (isMobile ? 'right-4' : 'right-[2vw]');

        const imgElement = (
          <div
            className={`absolute z-[90] pointer-events-auto ${bottomClass} ${rightClass} select-none flex flex-col items-end`}
            style={{
              opacity,
              ...(bottomStyle ? { bottom: bottomStyle } : {}),
            }}
          >
            <span className="text-[0.62vw] text-gray-400 font-medium tracking-wide mb-[0.2vw] select-none">
              Powered by
            </span>
            <img
              src={platformWm.src}
              alt="Platform Watermark"
              className="max-w-[7.5vw] max-h-[3.5vw] object-contain"
            />
          </div>
        );

        if (platformWm?.url) {
          return (
            <a
              href={platformWm.url.startsWith('http') ? platformWm.url : `https://${platformWm.url}`}
              target="_blank"
              rel="noopener noreferrer"
              className="cursor-pointer"
            >
              {imgElement}
            </a>
          );
        }

        return imgElement;
      })()}

      {/* Floating Canvas Enquiry Button */}
      {(() => {
        const isLeadFormEnabled = leadFormSettings?.enabled === true || leadFormSettings?.enabled === 'true';
        const enquiryBtn = leadFormSettings?.enquiryButton;
        const isEnquiryBtnEnabled = enquiryBtn?.enabled === true || enquiryBtn?.enabled === 'true';

        if (!isLeadFormEnabled || !isEnquiryBtnEnabled) return null;

        const pos = enquiryBtn?.position || 'top-right';
        const layoutNum = Number(activeLayout);
        const hasPageQuickAccess = settings?.navigation?.pageQuickAccess ?? true;
        const isBottomRightPageBoxLayout = (layoutNum === 2 || layoutNum === 6) && hasPageQuickAccess;
        const isProductWatermarkVisible = !(otherSetupSettings?.hideProductWatermark === true && canRemoveLayoutWatermark);
        const hasBrandingPlatformWm = Boolean(watermarkSettings?.platformWatermark?.src);

        let enquiryBottomStyle;
        if (pos === 'bottom-right') {
          if (isProductWatermarkVisible) {
            // Stack Enquiry Now neatly above the Powered by FlipiBook watermark
            if (isBottomRightPageBoxLayout) {
              if (isTablet) {
                enquiryBottomStyle = hasBrandingPlatformWm ? '31%' : '24%';
              } else if (isMobile) {
                if (layoutNum === 2 && isMobileLandscape) {
                  enquiryBottomStyle = hasBrandingPlatformWm ? 'calc(7vh + 10vw)' : 'calc(7vh + 6vw)';
                } else if (layoutNum === 6) {
                  enquiryBottomStyle = hasBrandingPlatformWm ? '11.5rem' : '8.5rem';
                } else {
                  enquiryBottomStyle = hasBrandingPlatformWm ? '8rem' : '6rem';
                }
              } else if (layoutNum === 6) {
                enquiryBottomStyle = hasBrandingPlatformWm ? 'calc(9.5vh + 10.6vw)' : 'calc(9.5vh + 5.9vw)';
              } else {
                enquiryBottomStyle = isFullscreen
                  ? (hasBrandingPlatformWm ? 'calc(10.5vh + 10.3vw)' : 'calc(10.5vh + 5.7vw)')
                  : (hasBrandingPlatformWm ? 'calc(8.5vh + 10.3vw)' : 'calc(8.5vh + 5.7vw)');
              }
            } else if (isTablet) {
              enquiryBottomStyle = hasBrandingPlatformWm ? '12vw' : '7.5vw';
            } else if (isMobile) {
              enquiryBottomStyle = hasBrandingPlatformWm
                ? (layoutNum === 6 ? '9.5rem' : '7.5rem')
                : (layoutNum === 6 ? '8rem' : '6rem');
            } else {
              enquiryBottomStyle = hasBrandingPlatformWm ? '12.2vw' : '7.7vw';
            }
          } else if (hasBrandingPlatformWm) {
            // Product watermark removed: move down to sit just above custom branding watermark
            if (isBottomRightPageBoxLayout) {
              if (isTablet) {
                enquiryBottomStyle = '24%';
              } else if (isMobile) {
                enquiryBottomStyle = layoutNum === 2 && isMobileLandscape ? 'calc(7vh + 6vw)' : (layoutNum === 6 ? '9rem' : '6rem');
              } else if (layoutNum === 6) {
                enquiryBottomStyle = 'calc(9.5vh + 7.5vw)';
              } else {
                enquiryBottomStyle = isFullscreen ? 'calc(10.5vh + 7.2vw)' : 'calc(8.5vh + 7.2vw)';
              }
            } else {
              enquiryBottomStyle = isTablet ? '9vw' : (isMobile ? (layoutNum === 6 ? '7.5rem' : '5.5rem') : '9vw');
            }
          }
        }

        const isBottomLeftPageBoxLayout = [1, 3, 4, 7].includes(layoutNum) && hasPageQuickAccess;
        const rightEdgeClass = isTablet ? 'right-[1.5vw]' : (isMobile ? 'right-4' : 'right-[2vw]');
        const bottomLeftClass = isBottomLeftPageBoxLayout
          ? (isTablet ? 'bottom-[7vh] left-[8.8vw]' : (isMobile ? 'bottom-16 left-24' : 'bottom-[8vh] left-[9vw]'))
          : (isTablet ? 'bottom-[4vw] left-[1.5vw]' : (isMobile ? 'bottom-16 left-4' : 'bottom-[4.5vw] left-[2vw]'));
        const positionClasses = {
          'top-left': isTablet ? 'top-[4vw] left-[1.5vw]' : (isMobile ? 'top-14 left-4' : 'top-[4.5vw] left-[2vw]'),
          'top-right': isTablet ? 'top-[4vw] right-[1.5vw]' : (isMobile ? 'top-14 right-4' : 'top-[4.5vw] right-[2vw]'),
          'bottom-left': bottomLeftClass,
          'bottom-right': enquiryBottomStyle
            ? rightEdgeClass
            : isBottomRightPageBoxLayout
              ? (isTablet ? 'bottom-[8vw] right-[1.5vw]' : (isMobile ? 'bottom-24 right-4' : 'bottom-[8vw] right-[2vw]'))
              : (isTablet ? 'bottom-[4vw] right-[1.5vw]' : (isMobile ? 'bottom-16 right-4' : 'bottom-[4.5vw] right-[2vw]'))
        }[pos] || (isTablet ? 'bottom-[4vw] right-[1.5vw]' : (isMobile ? 'bottom-16 right-4' : 'bottom-[4.5vw] right-[2vw]'));

        const bgFill = enquiryBtn?.bgFill && enquiryBtn.bgFill !== '#' ? enquiryBtn.bgFill : '#E05638';
        const bgOpacity = (enquiryBtn?.bgOpacity ?? 100) / 100;
        const textColor = enquiryBtn?.textColor && enquiryBtn.textColor !== '#' ? enquiryBtn.textColor : '#FFFFFF';
        const textOpacity = (enquiryBtn?.textOpacity ?? 100) / 100;
        const iconColor = enquiryBtn?.iconColor && enquiryBtn.iconColor !== '#' ? enquiryBtn.iconColor : textColor;
        const iconOpacity = (enquiryBtn?.iconOpacity ?? 100) / 100;
        const iconName = enquiryBtn?.icon && enquiryBtn.icon !== 'none' ? enquiryBtn.icon : 'lucide:message-square';
        const btnText = enquiryBtn?.text !== undefined ? enquiryBtn.text : 'Enquiry Now';
        const showText = enquiryBtn?.showText !== false;

        const hexToRgba = (hex, op) => {
          if (!hex || !hex.startsWith('#') || hex.length < 7) return hex;
          const r = parseInt(hex.slice(1, 3), 16) || 0;
          const g = parseInt(hex.slice(3, 5), 16) || 0;
          const b = parseInt(hex.slice(5, 7), 16) || 0;
          return `rgba(${r}, ${g}, ${b}, ${op})`;
        };

        const resolvedBg = hexToRgba(bgFill, bgOpacity);
        const resolvedText = hexToRgba(textColor, textOpacity);
        const resolvedIcon = hexToRgba(iconColor, iconOpacity);

        return (
          <div
            className={`absolute z-[999] pointer-events-auto transition-all ${positionClasses}`}
            style={enquiryBottomStyle ? { bottom: enquiryBottomStyle } : undefined}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (onOpenLeadForm) onOpenLeadForm();
              }}
              style={{
                backgroundColor: resolvedBg,
                color: resolvedText
              }}
              className="flex items-center gap-[0.45vw] px-[0.9vw] py-[0.55vw] rounded-full shadow-[0_0.4vw_1.2vw_rgba(0,0,0,0.18)] hover:brightness-110 active:scale-95 transition-all cursor-pointer font-medium text-[0.78vw] leading-none select-none max-sm:text-xs max-sm:px-3 max-sm:py-2"
              title={btnText || 'Enquiry'}
            >
              {iconName && iconName !== 'none' && (
                <Icon
                  icon={iconName}
                  className="w-[1vw] h-[1vw] shrink-0 max-sm:w-3.5 max-sm:h-3.5"
                  style={{ color: resolvedIcon }}
                />
              )}
              {showText && btnText && (
                <span className="tracking-tight whitespace-nowrap">{btnText}</span>
              )}
            </button>
          </div>
        );
      })()}
    </>
  );
};

export default SharedOverlays;
