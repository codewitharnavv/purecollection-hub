/**
 * Phone normalization — E.164, Nepal default (+977).
 * Accepts: 98XXXXXXXX, 97798XXXXXXXX, +977-98-XXXXXXX, 01-XXXXXXX (landlines stored as-is +977).
 */

const NP_MOBILE_RE = /^9(7[78])\d{7}$/; // 98/97-7/97-8 prefixes, 10 digits total
const NP_LANDLINE_RE = /^0?1\d{7}$|^0?\d{2}\d{6,7}$/; // loose landline

export function normalizePhoneE164(input: string, defaultCountry = '+977'): string | null {
  const digits = input.replace(/[\s\-().]/g, '');
  let e164: string;
  if (digits.startsWith('+')) {
    e164 = digits;
  } else if (digits.startsWith('00')) {
    e164 = '+' + digits.slice(2);
  } else if (NP_MOBILE_RE.test(digits)) {
    // Bare Nepali mobile like 9851234567
    e164 = defaultCountry + digits;
  } else if (digits.startsWith('977') && digits.length === 13 && NP_MOBILE_RE.test(digits.slice(3))) {
    e164 = '+' + digits;
  } else if (digits.startsWith('0')) {
    e164 = defaultCountry + digits.slice(1);
  } else if (NP_LANDLINE_RE.test(digits)) {
    e164 = defaultCountry + digits;
  } else {
    return null;
  }
  // Final sanity: + followed by 8–15 digits (E.164)
  if (!/^\+\d{8,15}$/.test(e164)) return null;
  return e164;
}

export function isNepaliMobile(e164: string): boolean {
  return /^\+9779[678]\d{8}$/.test(e164);
}

export function prettyPhone(e164: string): string {
  // +97798XXXXXXXX → +977 98-XXXXXXXX
  const m = e164.match(/^\+977(\d{2})(\d{8})$/);
  return m ? `+977 ${m[1]}-${m[2]}` : e164;
}
