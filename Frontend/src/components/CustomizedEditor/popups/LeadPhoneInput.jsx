import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import PhoneInputModule from 'react-phone-input-2';
import { isValidPhoneNumber, parsePhoneNumberFromString } from 'libphonenumber-js';
import 'react-phone-input-2/lib/style.css';

const PhoneInput = PhoneInputModule?.default || PhoneInputModule;

const parsePhoneValue = (val, defaultCountry = 'in', defaultDialCode = '91') => {
  if (!val || !String(val).trim()) {
    return {
      country: defaultCountry,
      nationalNumber: '',
      dialCode: defaultDialCode
    };
  }

  const raw = String(val).trim();
  const str = raw.startsWith('+') ? raw : `+${raw}`;
  try {
    const phoneNumber = parsePhoneNumberFromString(str);
    if (phoneNumber && phoneNumber.country) {
      return {
        country: phoneNumber.country.toLowerCase(),
        nationalNumber: phoneNumber.nationalNumber || '',
        dialCode: phoneNumber.countryCallingCode || defaultDialCode
      };
    }
  } catch {
    // Fallback below if partial/unparseable number
  }

  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith(defaultDialCode)) {
    return {
      country: defaultCountry,
      nationalNumber: digits.slice(defaultDialCode.length),
      dialCode: defaultDialCode
    };
  }

  return {
    country: defaultCountry,
    nationalNumber: digits,
    dialCode: defaultDialCode
  };
};

const LeadPhoneInput = ({
  value = '',
  onChange,
  hasError = false,
  isMobile = false,
  isTablet = false,
  inputBgColor = '#FFFFFF',
  bgStrokeColor = '#D1D5DB',
  textFillColor = '#111827'
}) => {
  const defaultCountry = 'in';
  const defaultDialCode = '91';

  const initialParsed = parsePhoneValue(value, defaultCountry, defaultDialCode);
  const [localValue, setLocalValue] = useState(initialParsed.nationalNumber);
  const [selectedCountry, setSelectedCountry] = useState(initialParsed.country);
  const [dialCode, setDialCode] = useState(initialParsed.dialCode);
  const containerRef = useRef(null);

  // Sync external value changes (e.g. template switch auto-populate or reset)
  useEffect(() => {
    const currentCombined = localValue ? `+${dialCode}${localValue}` : '';
    const incoming = value ? String(value).trim() : '';
    if (incoming !== currentCombined) {
      const parsed = parsePhoneValue(incoming, selectedCountry || defaultCountry, dialCode || defaultDialCode);
      setSelectedCountry(parsed.country);
      setDialCode(parsed.dialCode);
      setLocalValue(parsed.nationalNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Remove native title tooltip on flag button (same as CallInteractionInput)
  useEffect(() => {
    if (!containerRef.current) return;

    const removeTitle = () => {
      if (!containerRef.current) return;
      const flags = containerRef.current.querySelectorAll('.selected-flag');
      flags.forEach((el) => {
        if (el.hasAttribute('title')) {
          el.removeAttribute('title');
        }
      });
    };

    removeTitle();
    const observer = new MutationObserver(removeTitle);
    observer.observe(containerRef.current, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['title']
    });

    return () => observer.disconnect();
  }, []);

  const hasDigits = localValue.trim().length > 0;
  let isInvalid = false;
  if (hasDigits) {
    try {
      isInvalid = !isValidPhoneNumber(localValue, selectedCountry.toUpperCase());
    } catch {
      isInvalid = true;
    }
  }

  const isValidAndFilled = hasDigits && !isInvalid;
  const showInvalidState = isInvalid || hasError;

  const neutralBorder =
    bgStrokeColor && bgStrokeColor !== 'transparent' && bgStrokeColor !== '#'
      ? bgStrokeColor
      : '#D1D5DB';

  const borderColor = isValidAndFilled
    ? '#22C55E'
    : showInvalidState
      ? '#EF4444'
      : neutralBorder;

  const buttonBgColor = isValidAndFilled
    ? '#F0FDF4'
    : showInvalidState
      ? '#FEF2F2'
      : '#F3F4F6';

  const activeTextColor = showInvalidState ? '#EF4444' : textFillColor;

  const sizing = isMobile
    ? {
        height: '40px',
        borderRadius: '0.5rem',
        fontSize: '12px',
        buttonWidth: '46px',
        paddingLeft: '54px',
        paddingRight: '34px',
        dropdownWidth: '220px',
        dropdownFontSize: '12px',
        dropdownMaxHeight: '160px',
        badgeSize: 'w-4 h-4',
        badgeIconSize: 'text-[10px]',
        badgeRight: 'right-2.5',
        errorClass: 'text-[11px] mt-1'
      }
    : isTablet
      ? {
          height: '2.05vw',
          borderRadius: '0.4vw',
          fontSize: '0.55vw',
          buttonWidth: '2.5vw',
          paddingLeft: '3vw',
          paddingRight: '1.8vw',
          dropdownWidth: '12vw',
          dropdownFontSize: '0.65vw',
          dropdownMaxHeight: '18vh',
          badgeSize: 'w-[0.85vw] h-[0.85vw]',
          badgeIconSize: 'text-[0.55vw]',
          badgeRight: 'right-[0.5vw]',
          errorClass: 'text-[0.52vw] mt-[0.2vw]'
        }
      : {
          height: '2.35vw',
          borderRadius: '0.6vw',
          fontSize: '0.75vw',
          buttonWidth: '3.1vw',
          paddingLeft: '3.6vw',
          paddingRight: '2.3vw',
          dropdownWidth: '14vw',
          dropdownFontSize: '0.75vw',
          dropdownMaxHeight: '20vh',
          badgeSize: 'w-[1vw] h-[1vw]',
          badgeIconSize: 'text-[0.7vw]',
          badgeRight: 'right-[0.7vw]',
          errorClass: 'text-[0.65vw] mt-[0.25vw]'
        };

  return (
    <div className="w-full lead-phone-input" ref={containerRef}>
      <style>{`
        .lead-phone-input .react-tel-input .flag-dropdown .selected-flag,
        .lead-phone-input .react-tel-input .flag-dropdown:hover .selected-flag,
        .lead-phone-input .react-tel-input .flag-dropdown.open-dropdown .selected-flag,
        .lead-phone-input .react-tel-input .flag-dropdown:focus .selected-flag {
          background-color: transparent !important;
          width: 100% !important;
          justify-content: center !important;
        }
        .lead-phone-input .react-tel-input .country-list {
          margin: 0 !important;
          left: 0 !important;
          transform: none !important;
          top: 100% !important;
          bottom: auto !important;
          margin-top: 4px !important;
          z-index: 99999 !important;
        }
        .lead-phone-input .react-tel-input .country-list .country {
          padding: 7px 10px 7px 42px !important;
        }
        .lead-phone-input .react-tel-input .country-list .flag {
          left: 12px !important;
          margin-top: 1px !important;
        }
      `}</style>

      <div className="relative w-full" style={{ height: sizing.height }}>
        <PhoneInput
          country={selectedCountry}
          preferredCountries={['in', 'us', 'gb']}
          disableCountryGuess={true}
          value={`+${dialCode}${localValue}`}
          onChange={(phone, data) => {
            const cleanPhone = (phone || '').replace(/\D/g, '');
            const nextCountry = data?.countryCode || selectedCountry;
            const nextDial = (data?.dialCode || dialCode || '').replace(/\D/g, '');

            let nationalNum = '';
            if (nextDial && cleanPhone.startsWith(nextDial)) {
              nationalNum = cleanPhone.substring(nextDial.length);
            } else if (cleanPhone.length > nextDial.length) {
              nationalNum = cleanPhone;
            }

            setLocalValue(nationalNum);
            if (nextCountry && nextCountry !== selectedCountry) {
              setSelectedCountry(nextCountry);
            }
            if (nextDial && nextDial !== dialCode) {
              setDialCode(nextDial);
            }

            const nextHasDigits = nationalNum.trim().length > 0;
            let nextValid = false;
            if (nextHasDigits) {
              try {
                nextValid = isValidPhoneNumber(nationalNum, nextCountry.toUpperCase());
              } catch {
                nextValid = false;
              }
            }

            const combined = nextHasDigits ? `+${nextDial}${nationalNum}` : '';
            if (onChange) {
              onChange(combined, {
                isValid: nextValid,
                hasDigits: nextHasDigits,
                country: nextCountry,
                dialCode: nextDial
              });
            }
          }}
          placeholder="1234567890"
          containerStyle={{
            width: '100%',
            height: '100%'
          }}
          inputStyle={{
            width: '100%',
            height: '100%',
            border: `1px solid ${borderColor}`,
            borderRadius: sizing.borderRadius,
            fontSize: sizing.fontSize,
            color: activeTextColor,
            fontWeight: '500',
            paddingLeft: sizing.paddingLeft,
            paddingRight: sizing.paddingRight,
            backgroundColor: inputBgColor,
            outline: 'none',
            fontFamily: 'inherit',
            boxShadow: isValidAndFilled
              ? '0 0 0 3px rgba(34,197,94,0.15)'
              : showInvalidState
                ? '0 0 0 2px rgba(239,68,68,0.15)'
                : '0 1px 2px rgba(0,0,0,0.05)',
            transition: 'all 0.25s ease'
          }}
          buttonStyle={{
            backgroundColor: buttonBgColor,
            borderTop: `1px solid ${borderColor}`,
            borderBottom: `1px solid ${borderColor}`,
            borderLeft: `1px solid ${borderColor}`,
            borderRight: '1px solid #D1D5DB',
            borderRadius: `${sizing.borderRadius} 0 0 ${sizing.borderRadius}`,
            width: sizing.buttonWidth,
            height: '100%',
            top: '0',
            left: '0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.25s ease'
          }}
          dropdownStyle={{
            width: sizing.dropdownWidth,
            maxHeight: sizing.dropdownMaxHeight,
            fontSize: sizing.dropdownFontSize,
            borderRadius: sizing.borderRadius,
            boxShadow: '0 10px 25px rgba(0,0,0,0.12)',
            border: '1px solid #E5E7EB',
            textAlign: 'left',
            zIndex: 99999
          }}
        />

        {/* Green checkmark inside input when valid */}
        {isValidAndFilled && (
          <div className={`absolute ${sizing.badgeRight} top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none z-10`}>
            <div className={`${sizing.badgeSize} bg-[#22C55E] rounded-full flex items-center justify-center`}>
              <Icon
                icon="lucide:check"
                className={`text-white ${sizing.badgeIconSize}`}
                strokeWidth="3"
              />
            </div>
          </div>
        )}
      </div>

      {/* Live validation error message */}
      {isInvalid && (
        <p className={`text-[#EF4444] font-normal leading-tight ${sizing.errorClass}`}>
          Please enter a valid phone number
        </p>
      )}
    </div>
  );
};

export default LeadPhoneInput;
