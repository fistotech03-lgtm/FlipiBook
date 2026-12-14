import React from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import UpgradeBanner from '../../assets/pricing/UpgradeBanner.jpg';

const DEFAULT_TITLE = 'Unlock Premium Features';
const DEFAULT_MESSAGE =
  'This feature is not included in your current plan. Upgrade to unlock more possibilities with FlipiBook.';

const PremiumUpgradeModal = ({
  isOpen,
  onClose,
  title,
  message,
  requiredPlan,
  quotaInfo = null, // optional { used, max, label }
  onUpgrade
}) => {
  const navigate = useNavigate();

  if (!isOpen) return null;

  const handleUpgrade = () => {
    try {
      localStorage.removeItem('hide_upgrade_card');
      sessionStorage.removeItem('hide_upgrade_card');
    } catch (_) {}

    if (onUpgrade) {
      onUpgrade();
    } else {
      onClose?.();
      navigate('/pricing');
    }
  };

  const quotaPercent =
    quotaInfo && quotaInfo.max > 0
      ? Math.min(100, Math.round((quotaInfo.used / quotaInfo.max) * 100))
      : 100;

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] font-sans"
      onClick={onClose}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white rounded-2xl shadow-2xl border border-gray-100 w-full max-w-[660px] p-5 sm:p-6 overflow-hidden select-none"
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
        >
          <Icon icon="lucide:x" className="w-4 h-4" />
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 sm:gap-6 items-center">
          {/* Left Column: 3D Illustration */}
          <div className="sm:col-span-5 rounded-xl overflow-hidden bg-[#151822] aspect-square shadow-inner">
            <img
              src={UpgradeBanner}
              alt="Unlock Premium Features"
              className="w-full h-full object-cover"
              draggable={false}
            />
          </div>

          {/* Right Column: Content & Actions */}
          <div className="sm:col-span-7 flex flex-col justify-center text-left pr-1">
            {/* Gold Crown Icon */}
            <div className="mb-3">
              <Icon
                icon="lucide:crown"
                className="w-9 h-9 text-[#eab308]"
              />
            </div>

            {/* Title */}
            <h3 className="text-[22px] sm:text-[25px] font-bold text-gray-900 tracking-tight leading-tight mb-2.5">
              {title || DEFAULT_TITLE}
            </h3>

            {/* Description */}
            <p className="text-xs sm:text-[13px] text-gray-500 leading-relaxed mb-4">
              {message || DEFAULT_MESSAGE}
            </p>

            {/* Optional Required Plan / Quota Pill */}
            {quotaInfo ? (
              <div className="w-full bg-gray-50 border border-gray-200/80 rounded-lg p-3 mb-4">
                <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-1.5">
                  <span>{quotaInfo.label}</span>
                  <span className="text-[#ec5137] tabular-nums">
                    {quotaInfo.used} / {quotaInfo.max}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#ec5137] rounded-full transition-all duration-300"
                    style={{ width: `${quotaPercent}%` }}
                  />
                </div>
              </div>
            ) : requiredPlan ? (
              <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-[11px] font-semibold mb-4">
                <Icon icon="lucide:sparkles" className="w-3.5 h-3.5 text-amber-500" />
                <span>Included in {requiredPlan} plan &amp; above</span>
              </div>
            ) : null}

            {/* Action Buttons */}
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-[13px] font-medium text-gray-500 transition-colors cursor-pointer whitespace-nowrap"
              >
                Maybe Later
              </button>
              <button
                type="button"
                onClick={handleUpgrade}
                className="flex-1 py-2.5 px-5 rounded-lg bg-[#262930] hover:bg-[#1a1c22] text-white text-xs sm:text-[13px] font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <span>Upgrade Now</span>
                <Icon icon="lucide:arrow-right" className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PremiumUpgradeModal;
