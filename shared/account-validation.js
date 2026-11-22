/** Shared validation helpers used by both the browser form and Express API. */
const FULL_NAME_PART = /^[\p{L}\p{M}]+(?:[.'’\-][\p{L}\p{M}]+)*\.?$/u;
const TEN_DIGIT_CONTACT = /^\d{10}$/;

export function isValidFullName(value) {
  const parts = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length >= 2 && parts.every((part) => FULL_NAME_PART.test(part));
}

/** Contact numbers are stored as exactly ten digits (no country prefix or separators). */
export function isValidContactNumber(value) {
  return TEN_DIGIT_CONTACT.test(String(value ?? '').trim());
}
