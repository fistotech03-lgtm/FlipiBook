import React from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X, ArrowRight, AlertTriangle } from 'lucide-react';
import { formatStorageMB } from '../utils/storage/storageValidation';

const StorageLimitModal = ({
  isOpen,
  onClose,
  storage,
  requiredSize = 0,
  isFull = false,
  onUpgrade
}) => {
  const navigate = useNavigate();

  if (!isOpen) return null;

  const used = storage?.used || 0;
  const total = typeof storage?.total === 'number' && storage.total >= 0 ? storage.total : 100 * 1024 * 1024;
  const available = Math.max(0, total - used);
  const storagePercent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 100;
  const isMediaStorage = storage?.storageType === 'media';
  const storageLabel = isMediaStorage ? 'Media Gallery' : 'Book Assets';

  const usedFormatted = formatStorageMB(used);
  const totalFormatted = formatStorageMB(total);
  const availableFormatted = formatStorageMB(available);
  const requiredFormatted = formatStorageMB(requiredSize);

  const handleUpgradeClick = () => {
    try {
      localStorage.removeItem('hide_upgrade_card');
      sessionStorage.removeItem('hide_upgrade_card');
    } catch (e) {}

    if (onUpgrade) {
      onUpgrade();
    } else {
      onClose();
      navigate('/settings/profile');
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
          onClick={onClose}
          className="absolute top-[1vw] right-[1vw] text-gray-400 hover:text-gray-600 hover:bg-gray-100 p-[0.35vw] rounded-full transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X size="1vw" strokeWidth={2} />
        </button>

        <div className="flex flex-col items-center text-center">
          {/* Top Storage Icon Badge */}
          <div className="w-[3vw] h-[3vw] rounded-full bg-red-50 border border-red-100 flex items-center justify-center text-[#ea543a] mb-[0.75vw]">
            <div className="relative flex items-center justify-center">
              <svg width="1.45vw" height="1.45vw" viewBox="0 0 24 24" fill="none" stroke="#ea543a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <ellipse cx="12" cy="5" rx="8.5" ry="2.8" />
                <path d="M3.5 5v7c0 1.55 3.8 2.8 8.5 2.8s8.5-1.25 8.5-2.8V5" />
                <path d="M3.5 12v7c0 1.55 3.8 2.8 8.5 2.8s8.5-1.25 8.5-2.8v-7" />
              </svg>
              <div className="absolute -top-[0.12vw] -right-[0.12vw] w-[0.45vw] h-[0.45vw] bg-[#ea543a] rounded-full ring-[0.12vw] ring-white"></div>
            </div>
          </div>

          {/* Heading */}
          <h3 className="text-[1.15vw] font-semibold text-gray-900 tracking-tight mb-[0.4vw]">
            {isFull ? `${storageLabel} Full` : `${storageLabel} Limit Exceeded`}
          </h3>

          {/* Descriptive Message */}
          <p className="text-[0.8vw] text-gray-500 leading-relaxed mb-[1.1vw] px-[0.3vw]">
            {isFull ? (
              <>
                You have reached your {storageLabel.toLowerCase()} capacity of <span className="font-semibold text-gray-800 whitespace-nowrap">{totalFormatted}</span>.
                {isMediaStorage
                  ? ' You can still create books and add assets directly inside a book.'
                  : ' No more Book Assets space is available to upload new files.'}
              </>
            ) : requiredSize > 0 ? (
              <>
                Uploading this file requires <span className="font-semibold text-gray-800 whitespace-nowrap">{requiredFormatted}</span>, but you only have <span className="font-semibold text-gray-800 whitespace-nowrap">{availableFormatted}</span> of {storageLabel} available.
              </>
            ) : (
              <>
                Uploading this file will exceed your allocated {storageLabel} capacity. Please upgrade your plan to continue uploading.
              </>
            )}
          </p>

          {/* Storage Widget Card */}
          <div className="w-full bg-gray-50/80 border border-gray-200/80 rounded-[0.75vw] p-[0.95vw] text-left mb-[1vw]">
            {/* Top Row: Icon + Storage title + percentage */}
            <div className="flex items-center justify-between mb-[0.5vw]">
              <div className="flex items-center gap-[0.45vw]">
                <div className="relative flex items-center justify-center">
                  <svg width="0.95vw" height="0.95vw" viewBox="0 0 24 24" fill="none" stroke="#ea543a" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <ellipse cx="12" cy="5" rx="8.5" ry="2.8" />
                    <path d="M3.5 5v7c0 1.55 3.8 2.8 8.5 2.8s8.5-1.25 8.5-2.8V5" />
                    <path d="M3.5 12v7c0 1.55 3.8 2.8 8.5 2.8s8.5-1.25 8.5-2.8v-7" />
                  </svg>
                  <div className="absolute -top-[0.06vw] -right-[0.08vw] w-[0.32vw] h-[0.32vw] bg-[#ea543a] rounded-full ring-2 ring-white"></div>
                </div>
                <span className="text-[0.8vw] font-semibold text-gray-700">{storageLabel}</span>
              </div>
              <span className="text-[0.76vw] font-semibold text-[#ea543a] tabular-nums">{storagePercent}%</span>
            </div>

            {/* Coral/Red Progress Bar */}
            <div className="w-full h-[0.4vw] bg-gray-200 rounded-full overflow-hidden mb-[0.5vw]">
              <div
                className="h-full bg-[#ea543a] rounded-full transition-all duration-500 ease-out"
                style={{ width: `${Math.min(100, storagePercent)}%` }}
              />
            </div>

            {/* Bottom Row Stats */}
            <div className="flex items-center justify-between text-[0.72vw] text-gray-600 font-medium tabular-nums">
              <span>{usedFormatted} of {totalFormatted} used</span>
              <span className="text-gray-400 font-normal">({availableFormatted} free)</span>
            </div>
          </div>

          {/* Intimation callout */}
          <div className="w-full flex items-center gap-[0.5vw] text-amber-700 bg-amber-50/80 border border-amber-200/70 rounded-[0.65vw] px-[0.85vw] py-[0.55vw] text-[0.73vw] mb-[1.25vw] text-left">
            <AlertTriangle size="0.9vw" className="text-amber-500 shrink-0" />
            <span>Upgrade your plan to unlock more storage and unlimited uploads.</span>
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

export default StorageLimitModal;
