import React from 'react';
import { Icon } from '@iconify/react';

const hexToRgba = (hex, opacity) => {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return hex;
  const r = parseInt(hex.slice(1, 3), 16) || 0;
  const g = parseInt(hex.slice(3, 5), 16) || 0;
  const b = parseInt(hex.slice(5, 7), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
};

/**
 * Floating or inline Lead Form Enquiry trigger button shared across overlays and mobile layouts.
 */
const EnquiryButton = ({
  leadFormSettings,
  onOpenLeadForm,
  isTablet = false,
  compact = false,
  className = '',
}) => {
  const isLeadEnabled = leadFormSettings?.enabled === true || leadFormSettings?.enabled === 'true';
  const enquiryBtn = leadFormSettings?.enquiryButton;
  const isEnquiryEnabled = enquiryBtn?.enabled === true || enquiryBtn?.enabled === 'true';
  if (!isLeadEnabled || !isEnquiryEnabled) return null;

  const bgFill = enquiryBtn?.bgFill && enquiryBtn.bgFill !== '#' ? enquiryBtn.bgFill : '#E05638';
  const bgOpacity = (enquiryBtn?.bgOpacity ?? 100) / 100;
  const textColor = enquiryBtn?.textColor && enquiryBtn.textColor !== '#' ? enquiryBtn.textColor : '#FFFFFF';
  const textOpacity = (enquiryBtn?.textOpacity ?? 100) / 100;
  const iconColor = enquiryBtn?.iconColor && enquiryBtn.iconColor !== '#' ? enquiryBtn.iconColor : textColor;
  const iconOpacity = (enquiryBtn?.iconOpacity ?? 100) / 100;
  const iconName = enquiryBtn?.icon && enquiryBtn.icon !== 'none' ? enquiryBtn.icon : 'lucide:message-square';
  const btnText = enquiryBtn?.text !== undefined ? enquiryBtn.text : 'Enquiry Now';
  const showText = enquiryBtn?.showText !== false;

  const sizeClass = compact
    ? 'gap-1.5 px-2.5 py-1.5 text-[11px] shadow-[0_2px_8px_rgba(0,0,0,0.18)]'
    : isTablet
      ? 'gap-[0.65cqw] px-[1.35cqw] py-[0.8cqw] text-[1.2cqw] shadow-[0_0.4vw_1.2vw_rgba(0,0,0,0.18)] max-sm:text-xs max-sm:px-3 max-sm:py-2'
      : 'gap-[0.45vw] px-[0.9vw] py-[0.55vw] text-[0.78vw] shadow-[0_0.4vw_1.2vw_rgba(0,0,0,0.18)] max-sm:text-xs max-sm:px-3 max-sm:py-2';

  const iconSizeClass = compact
    ? 'w-3.5 h-3.5'
    : isTablet
      ? 'w-[1.5cqw] h-[1.5cqw] max-sm:w-3.5 max-sm:h-3.5'
      : 'w-[1vw] h-[1vw] max-sm:w-3.5 max-sm:h-3.5';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (onOpenLeadForm) onOpenLeadForm();
      }}
      style={{
        backgroundColor: hexToRgba(bgFill, bgOpacity),
        color: hexToRgba(textColor, textOpacity),
      }}
      className={`flex items-center rounded-full hover:brightness-110 active:scale-95 transition-all cursor-pointer font-medium leading-none select-none ${sizeClass} ${className}`}
      title={btnText || 'Enquiry'}
    >
      {iconName && iconName !== 'none' && (
        <Icon
          icon={iconName}
          className={`${iconSizeClass} shrink-0`}
          style={{ color: hexToRgba(iconColor, iconOpacity) }}
        />
      )}
      {showText && btnText && (
        <span className="tracking-tight whitespace-nowrap">{btnText}</span>
      )}
    </button>
  );
};

export default EnquiryButton;
