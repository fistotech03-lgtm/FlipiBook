import React from 'react';

export const getLogoAnimationStyle = (anim) => {
  switch (anim) {
    case 'bounce':
      return { animation: 'preloaderJump 1.2s infinite ease-in-out' };
    case 'slide':
      return { animation: 'preloaderSlide 1.6s infinite ease-in-out' };
    case 'fade':
      return { animation: 'preloaderFade 1.6s infinite ease-in-out' };
    case 'pulse':
      return { animation: 'preloaderPulse 1.4s infinite ease-in-out' };
    case 'none':
    default:
      return {};
  }
};

const DEFAULT_BG = '#22252A';
const DEFAULT_TEXT = '#ffffff';
const DEFAULT_SPINNER = '#E04752';

const PreloaderOverlay = ({ isLoading, preloaderSettings, loadingProgress = 0, contained = false }) => {
  if (!isLoading || preloaderSettings?.enabled === false) return null;

  // Determine if user has set a custom preloader
  const isCustom = preloaderSettings?.isCustom === true;
  const isComplete = loadingProgress >= 100;

  // Keyframes for animations
  const keyframesStyle = (
    <style>{`
      @keyframes preloaderJump {
        0%, 100% {
          transform: translateY(0);
        }
        50% {
          transform: translateY(-16px);
        }
      }
      @keyframes preloaderSlide {
        0%, 100% {
          transform: translateX(-18px);
        }
        50% {
          transform: translateX(18px);
        }
      }
      @keyframes preloaderFade {
        0%, 100% {
          opacity: 0.25;
          transform: scale(0.96);
        }
        50% {
          opacity: 1;
          transform: scale(1.02);
        }
      }
      @keyframes preloaderPulse {
        0%, 100% {
          transform: scale(0.92);
        }
        50% {
          transform: scale(1.08);
        }
      }
    `}</style>
  );

  const displayOption = !isCustom
    ? 'preloader-only'
    : (preloaderSettings?.displayOption || (
        preloaderSettings?.layout === 'logo-only'
          ? 'logo-only'
          : (preloaderSettings?.logo ? 'both' : 'preloader-only')
      ));

  const rawText = preloaderSettings?.text;
  const displayText = !isCustom
    ? 'Preparing Flipibook'
    : ((!rawText || rawText === 'Loading Modal Please Wait....' || rawText === 'Loading Flipbook Please Wait....' || rawText === 'Preparing Flipbook...')
        ? 'Preparing Flipibook'
        : rawText);

  // Logo animation (enabled for both logo-only and both)
  const logoAnimation = preloaderSettings?.logoAnimation || 'fade';
  const animStyle = getLogoAnimationStyle(logoAnimation);

  const customBg = !isCustom
    ? DEFAULT_BG
    : ((!preloaderSettings?.bgColor || preloaderSettings.bgColor === '#D6E0F4')
        ? DEFAULT_BG
        : preloaderSettings.bgColor);
  const customColor = !isCustom ? DEFAULT_TEXT : (preloaderSettings?.textColor || DEFAULT_TEXT);
  const customSpinner = !isCustom
    ? DEFAULT_SPINNER
    : ((!preloaderSettings?.spinnerColor || preloaderSettings.spinnerColor === '#3B3C8A')
        ? DEFAULT_SPINNER
        : preloaderSettings.spinnerColor);

  const activeLayout = !isCustom ? 'spinner' : (preloaderSettings?.layout || 'spinner');
  const shouldShowText = !isCustom ? true : (preloaderSettings?.showText !== false);
  const activeTextPosition = !isCustom ? 'bottom' : (preloaderSettings?.textPosition || 'bottom');
  const shouldShowPercentage = !isCustom ? false : Boolean(preloaderSettings?.showPercentage);

  // Logo sizing (default 100%)
  const logoScale = ((preloaderSettings?.logoSize !== undefined ? preloaderSettings.logoSize : 100) / 100);

  return (
    <div 
      className={`${contained ? 'absolute inset-0 z-[50]' : 'fixed inset-0 z-[999999]'} flex flex-col items-center justify-center transition-opacity duration-300 ${
        isComplete ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundColor: customBg,
        color: customColor
      }}
    >
      {keyframesStyle}

      <div className={`flex items-center gap-5 px-4 text-center ${activeTextPosition === 'top' ? 'flex-col-reverse' : 'flex-col'}`}>
        {/* OPTION A: Logo Only */}
        {displayOption === 'logo-only' ? (
          <div className="flex flex-col items-center gap-3">
            {preloaderSettings?.logo ? (
              <div className="flex items-center justify-center p-2" style={animStyle}>
                <img
                  src={preloaderSettings.logo}
                  alt="Preloader Logo"
                  className="object-contain drop-shadow-sm transition-all"
                  style={{
                    height: `${Math.round(75 * logoScale)}px`,
                    maxWidth: `${Math.round(220 * logoScale)}px`,
                  }}
                />
              </div>
            ) : (
              <div className="flex items-center justify-center p-2" style={animStyle}>
                <div
                  className="rounded-2xl bg-white/10 flex items-center justify-center border border-white/10 shadow-sm transition-all"
                  style={{
                    width: `${Math.round(64 * logoScale)}px`,
                    height: `${Math.round(64 * logoScale)}px`,
                  }}
                >
                  <span style={{ fontSize: `${Math.round(30 * logoScale)}px` }}>📖</span>
                </div>
              </div>
            )}
            {shouldShowPercentage && (
              <span
                className="font-bold text-sm tracking-wide"
                style={{
                  fontFamily: preloaderSettings?.percentageFont || 'Poppins',
                  fontSize: preloaderSettings?.percentageFontSize
                    ? `${preloaderSettings.percentageFontSize}px`
                    : undefined,
                }}
              >
                {loadingProgress}%
              </span>
            )}
          </div>
        ) : (
          /* OPTION B (Preloader Only) or OPTION C (Both: Static Logo + Preloader below) */
          <div className="flex flex-col items-center justify-center gap-4">
            {/* Show Logo when displayOption is 'both' */}
            {displayOption === 'both' && preloaderSettings?.logo && (
              <div className="flex items-center justify-center" style={animStyle}>
                <img
                  src={preloaderSettings.logo}
                  alt="Preloader Logo"
                  className="object-contain transition-all"
                  style={{
                    height: `${Math.round(60 * logoScale)}px`,
                    maxWidth: `${Math.round(180 * logoScale)}px`,
                  }}
                />
              </div>
            )}

            {/* Preloader Indicator (Spinner, Bar, or Dots) */}
            {activeLayout === 'bar' ? (
              <div className="flex flex-col items-center gap-2.5 w-[220px] max-w-[80vw]">
                <div className="w-full bg-gray-600/30 h-[6px] rounded-full overflow-hidden">
                  <div 
                    className="h-full rounded-full transition-all duration-100 ease-out" 
                    style={{ 
                      width: `${loadingProgress}%`, 
                      backgroundColor: customSpinner 
                    }}
                  />
                </div>
                {shouldShowPercentage && (
                  <span 
                    className="font-semibold text-xs"
                    style={{ 
                      fontFamily: preloaderSettings?.percentageFont || 'Poppins',
                      fontSize: preloaderSettings?.percentageFontSize
                        ? `${preloaderSettings.percentageFontSize}px`
                        : undefined
                    }}
                  >
                    {loadingProgress}%
                  </span>
                )}
              </div>
            ) : activeLayout === 'dots' ? (
              <div className="flex flex-col items-center gap-2 py-1">
                <div className="flex items-center gap-2">
                  <div
                    className="w-3 h-3 rounded-full animate-bounce [animation-delay:-0.3s]"
                    style={{ backgroundColor: customSpinner }}
                  />
                  <div
                    className="w-3 h-3 rounded-full animate-bounce [animation-delay:-0.15s]"
                    style={{ backgroundColor: customSpinner }}
                  />
                  <div
                    className="w-3 h-3 rounded-full animate-bounce"
                    style={{ backgroundColor: customSpinner }}
                  />
                </div>
                {shouldShowPercentage && (
                  <span 
                    className="font-semibold text-xs mt-1"
                    style={{ 
                      fontFamily: preloaderSettings?.percentageFont || 'Poppins',
                      fontSize: preloaderSettings?.percentageFontSize
                        ? `${preloaderSettings.percentageFontSize}px`
                        : undefined
                    }}
                  >
                    {loadingProgress}%
                  </span>
                )}
              </div>
            ) : (
              /* Default Circular Spinner: rendered strictly below logo */
              <div className="relative flex flex-col items-center justify-center">
                <div 
                  className="w-10 h-10 border-[2.5px] border-t-transparent rounded-full animate-spin"
                  style={{ 
                    borderColor: `${customSpinner} ${customSpinner} ${customSpinner} transparent` 
                  }}
                />
                {shouldShowPercentage && (
                  <span 
                    className="font-bold text-[11px] mt-2"
                    style={{ 
                      fontFamily: preloaderSettings?.percentageFont || 'Poppins',
                      fontSize: preloaderSettings?.percentageFontSize
                        ? `${preloaderSettings.percentageFontSize}px`
                        : undefined
                    }}
                  >
                    {loadingProgress}%
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Text */}
        {shouldShowText && displayText && (
          <p 
            className="font-medium text-sm tracking-wide text-center max-w-[320px] truncate"
            style={{ 
              color: customColor,
              fontFamily: isCustom ? (preloaderSettings?.font || 'Poppins') : 'Poppins',
              fontSize: isCustom && preloaderSettings?.fontSize ? `${preloaderSettings.fontSize}px` : undefined
            }}
          >
            {displayText}
          </p>
        )}
      </div>
    </div>
  );
};

export default PreloaderOverlay;
