import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

/**
 * Validates that a phone number is a valid mobile (or mobile-compatible) number
 * for the selected country (e.g., rejects landline prefixes such as 5xxx in India).
 */
export const validateLeadPhoneNumber = (value, countryCode) => {
  if (!value || !String(value).trim()) return false;
  const raw = String(value).trim();

  try {
    const upperCountry = countryCode ? String(countryCode).toUpperCase() : undefined;
    const phoneNumber = upperCountry
      ? parsePhoneNumberFromString(raw, upperCountry)
      : parsePhoneNumberFromString(raw.startsWith('+') ? raw : `+${raw}`);

    if (!phoneNumber || !phoneNumber.isValid()) return false;

    const type = phoneNumber.getType();
    return type === 'MOBILE' || type === 'FIXED_LINE_OR_MOBILE';
  } catch {
    return false;
  }
};
