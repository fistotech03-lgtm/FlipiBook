import React from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import diamondUpgradeImg from '../../assets/pricing/diamond-upgrade.webp';
import goldUpgradeImg from '../../assets/pricing/gold-upgrade.webp';
import silverUpgradeImg from '../../assets/pricing/silver-upgrade.webp';
import diamondIconSvg from '../../assets/pricing/Dimond.svg';
import goldIconSvg from '../../assets/pricing/Gold.svg';
import silverIconSvg from '../../assets/pricing/Silver.svg';

const DEFAULT_MESSAGE =
  'This feature is not included in your current plan. Upgrade to unlock more possibilities with FlipiBook.';

const PLAN_THEMES = {
  diamond: {
    image: diamondUpgradeImg,
    defaultTitle: 'Unlock Premium Features',
    iconSrc: diamondIconSvg,
    iconAlt: 'Diamond',
    badgeClass: 'bg-blue-50 border-blue-200/80 text-blue-800',
    badgeIconClass: 'text-blue-500',
  },
  gold: {
    image: goldUpgradeImg,
    defaultTitle: 'Unlock Gold Features',
    iconSrc: goldIconSvg,
    iconAlt: 'Gold',
    badgeClass: 'bg-amber-50 border-amber-200/80 text-amber-800',
    badgeIconClass: 'text-amber-500',
  },
  silver: {
    image: silverUpgradeImg,
    defaultTitle: 'Unlock Silver Features',
    iconSrc: silverIconSvg,
    iconAlt: 'Silver',
    badgeClass: 'bg-slate-100 border-slate-200/90 text-slate-700',
    badgeIconClass: 'text-slate-500',
  },
};

const resolvePlanKey = (planStr) => {
  const norm = String(planStr || '').trim().toLowerCase();
  if (norm.includes('diamond') || norm.includes('premium') || norm.includes('enterprise')) {
    return 'diamond';
  }
  if (norm.includes('silver')) {
    return 'silver';
  }
  return 'gold';
};

const PremiumUpgradeModal = ({
  isOpen,
  onClose,
  title,
  message,
  requiredPlan,
  themePlan = null, // optional override for illustration/icon without showing the requiredPlan pill
  quotaInfo = null, // optional { used, max, label }
  onUpgrade
}) => {
  const navigate = useNavigate();

  if (!isOpen) return null;

  const planKey = resolvePlanKey(requiredPlan || themePlan);
  const theme = PLAN_THEMES[planKey] || PLAN_THEMES.gold;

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
          {/* Left Column: Plan-Specific 3D Illustration */}
          <div className="sm:col-span-5 rounded-xl overflow-hidden bg-[#151822] aspect-square shadow-inner">
            <img
              src={theme.image}
              alt={title || theme.defaultTitle}
              className="w-full h-full object-cover"
              draggable={false}
            />
          </div>

          {/* Right Column: Content & Actions */}
          <div className="sm:col-span-7 flex flex-col justify-center text-left pr-1">
            {/* Plan-Specific SVG Icon */}
            <div className="mb-3">
              <img
                src={theme.iconSrc}
                alt={theme.iconAlt}
                className="w-10 h-10 object-contain"
                draggable={false}
              />
            </div>

            {/* Title */}
            <h3 className="text-[22px] sm:text-[25px] font-bold text-gray-900 tracking-tight leading-tight mb-2.5">
              {title || theme.defaultTitle}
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
              <div className={`inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full border text-[11px] font-semibold mb-4 ${theme.badgeClass}`}>
                <Icon icon="lucide:sparkles" className={`w-3.5 h-3.5 ${theme.badgeIconClass}`} />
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
