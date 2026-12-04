import React from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X, ArrowRight, BookOpen, Sparkles } from 'lucide-react';

const UpgradeModal = ({
  isOpen,
  onClose,
  limitType = 'flipbooks', // 'flipbooks' | 'pages'
  used = 0,
  max = 1,
  planName = 'Bronze',
  onUpgrade
}) => {
  const navigate = useNavigate();

  if (!isOpen) return null;

  const isPages = limitType === 'pages';
  const remaining = Math.max(0, Number(max) - Number(used));
  const percent = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 100;

  const handleUpgradeClick = () => {
    try {
      localStorage.removeItem('hide_upgrade_card');
      sessionStorage.removeItem('hide_upgrade_card');
    } catch (_) {}

    if (onUpgrade) {
      onUpgrade();
    } else {
      onClose();
      navigate('/settings/billing');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-[1vw] bg-black/50 backdrop-blur-sm animate-in fade-in duration-200 font-sans">
      <div
        className="bg-white rounded-[1vw] shadow-2xl border border-gray-100 w-full max-w-[26vw] min-w-[340px] p-[1.5vw] overflow-hidden transform scale-100 animate-in zoom-in-95 duration-200 relative select-none"
        role="alertdialog"
        aria-modal="true"
      >
        {/* Close Button Top Right */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-[1vw] right-[1vw] text-gray-400 hover:text-gray-600 hover:bg-gray-100 p-[0.35vw] rounded-full transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X size="1vw" strokeWidth={2} />
        </button>

        <div className="flex flex-col items-center text-center">
          {/* Top Icon Badge */}
          <div className="w-[3vw] h-[3vw] rounded-full bg-orange-50 border border-orange-100 flex items-center justify-center text-[#ea543a] mb-[0.75vw]">
            <BookOpen className="w-[1.35vw] h-[1.35vw] text-[#ea543a]" strokeWidth={2} />
          </div>

          {/* Heading */}
          <h3 className="text-[1.15vw] font-semibold text-gray-900 tracking-tight mb-[0.4vw]">
            {isPages ? 'Page Limit Reached' : 'Flipbook Limit Reached'}
          </h3>

          {/* Descriptive Message */}
          <p className="text-[0.8vw] text-gray-500 leading-relaxed mb-[1.1vw] px-[0.3vw]">
            {isPages ? (
              <>
                Your <span className="font-semibold text-gray-800">{planName}</span> plan allows up to{' '}
                <span className="font-semibold text-gray-800 whitespace-nowrap">
                  {max} {Number(max) === 1 ? 'page' : 'pages'}
                </span>{' '}
                per flipbook ({used} requested/current). Upgrade your plan to add more pages.
              </>
            ) : (
              <>
                You have created{' '}
                <span className="font-semibold text-gray-800 whitespace-nowrap">
                  {used} of {max}
                </span>{' '}
                {Number(max) === 1 ? 'flipbook' : 'flipbooks'} allowed on your{' '}
                <span className="font-semibold text-gray-800">{planName}</span> plan.
                Upgrade your plan to create more flipbooks.
              </>
            )}
          </p>

          {/* Quota Progress Card */}
          <div className="w-full bg-gray-50/80 border border-gray-200/80 rounded-[0.75vw] p-[0.95vw] text-left mb-[1vw]">
            <div className="flex items-center justify-between mb-[0.5vw]">
              <div className="flex items-center gap-[0.45vw]">
                <BookOpen className="w-[0.95vw] h-[0.95vw] text-[#ea543a]" strokeWidth={2.1} />
                <span className="text-[0.8vw] font-semibold text-gray-700">
                  {isPages ? 'Pages per Flipbook' : 'Flipbooks Quota'}
                </span>
              </div>
              <span className="text-[0.76vw] font-semibold text-[#ea543a] tabular-nums">{percent}%</span>
            </div>

            <div className="w-full h-[0.4vw] bg-gray-200 rounded-full overflow-hidden mb-[0.5vw]">
              <div
                className="h-full bg-[#ea543a] rounded-full transition-all duration-500 ease-out"
                style={{ width: `${percent}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[0.72vw] text-gray-600 font-medium tabular-nums">
              <span>{used} of {max} {isPages ? 'pages' : 'created'}</span>
              <span className="text-gray-400 font-normal">({remaining} remaining)</span>
            </div>
          </div>

          {/* Callout */}
          <div className="w-full flex items-center gap-[0.5vw] text-amber-700 bg-amber-50/80 border border-amber-200/70 rounded-[0.65vw] px-[0.85vw] py-[0.55vw] text-[0.73vw] mb-[1.25vw] text-left">
            <Sparkles size="0.9vw" className="text-amber-500 shrink-0" />
            <span>Upgrade your plan to unlock more flipbooks, storage, and pro features.</span>
          </div>

          {/* Action Buttons */}
          <div className="w-full flex items-center gap-[0.75vw]">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-[0.625vw] px-[1vw] border border-gray-200 text-gray-600 font-semibold rounded-[0.75vw] text-[0.82vw] hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleUpgradeClick}
              className="flex-[1.35] py-[0.625vw] px-[1vw] bg-[#ea543a] hover:bg-[#d9482f] text-white font-semibold rounded-[0.75vw] text-[0.82vw] shadow-md shadow-orange-500/20 transition-colors flex items-center justify-center gap-[0.4vw] cursor-pointer"
            >
              <span>Upgrade Plan</span>
              <ArrowRight size="0.88vw" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default UpgradeModal;
