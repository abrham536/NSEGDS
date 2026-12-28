export const ETH_PHONE_REGEX = /^(\+?251|0)[79]\d{8}$/;
export const STRICT_10_DIGIT_PHONE_REGEX = /^0[79]\d{8}$/;
export const HOUSEHOLD_PHONE_REGEX = /^(?:0[79]\d{8}|\+251[79]\d{8})$/;
const ALPHANUMERIC_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9\-_/]{2,31}$/;
const PERSON_NAME_CHARS_REGEX = /^[\p{L}\s.'-]+$/u;

export const EXEMPT_REASON_OPTIONS = [
  { value: 'UNDERAGE_NO_ID', label: 'Underage (Too young for Kebele/National ID)' },
  { value: 'BIRTH_CERTIFICATE_PENDING', label: 'Birth Certificate Pending' },
  { value: 'ELDERLY_UNABLE', label: 'Elderly / Unable to Obtain ID' },
  { value: 'DISABILITY_UNABLE', label: 'Medical / Disability Exemption' },
  { value: 'OTHER_SPECIAL_CASE', label: 'Other Special Case' }
];

export const sanitizeDigitsOnly = (val, maxLength = 16) =>
  String(val || '').replace(/\D/g, '').slice(0, maxLength);

export const validatePersonName = (name, label = 'Full name') => {
  const clean = String(name || '').trim();
  if (clean.length < 2) {
    return { isValid: false, message: `${label} must be at least 2 characters` };
  }
  if (clean.length > 120) {
    return { isValid: false, message: `${label} must be under 120 characters` };
  }
  if (!/\p{L}/u.test(clean) || !PERSON_NAME_CHARS_REGEX.test(clean)) {
    return { isValid: false, message: `${label} must contain letters and cannot consist of numbers or invalid symbols` };
  }
  return { isValid: true, value: clean };
};

export const validateEthiopianPhone = (phone) => {
  const clean = String(phone || '').replace(/[\s-]+/g, '').trim();
  if (!clean) {
    return { isValid: false, message: 'Phone number is required' };
  }
  if (!ETH_PHONE_REGEX.test(clean)) {
    return {
      isValid: false,
      message: 'Enter a valid Ethiopian phone number (e.g. 0911223344 or +251911223344)'
    };
  }
  return { isValid: true, value: clean };
};

export const validateHouseholdPhone = (phone) => {
  const clean = String(phone || '').replace(/[\s-]+/g, '').trim();
  if (!clean) {
    return { isValid: false, message: 'Phone number is required' };
  }
  if (!HOUSEHOLD_PHONE_REGEX.test(clean)) {
    return {
      isValid: false,
      message: 'Household phone number must be 10 digits starting with 09 or 07, or +2519/+2517 (e.g. 0911223344 or +251911223344)'
    };
  }
  const normalized = /^\+251[79]\d{8}$/.test(clean) ? '0' + clean.slice(4) : clean;
  return { isValid: true, value: normalized };
};

export const validateNationalId16 = (idValue) => {
  const clean = String(idValue || '').trim();
  if (!clean) {
    return { isValid: false, message: 'National ID (Fayda) is required' };
  }
  if (!/^\d+$/.test(clean)) {
    return {
      isValid: false,
      message: 'National ID (Fayda) must accept numbers only'
    };
  }
  if (clean.length !== 16) {
    return {
      isValid: false,
      message: 'National ID (Fayda) must be exactly 16 numeric digits (e.g. 1234567890123456)'
    };
  }
  return { isValid: true, value: clean };
};

export const validateFaydaOrKebeleId = (idValue, idType = 'fayda') => {
  if (idType === 'fayda') {
    return validateNationalId16(idValue);
  }
  const clean = String(idValue || '').trim();
  if (!clean) {
    return { isValid: false, message: 'ID number is required' };
  }
  if (/^\d+$/.test(clean) && clean.length !== 16) {
    return {
      isValid: false,
      message: 'Numeric National ID (Fayda) must consist of exactly 16 digits (e.g. 1234567890123456)'
    };
  }
  if (!/^\d{16}$/.test(clean) && !ALPHANUMERIC_ID_REGEX.test(clean)) {
    return {
      isValid: false,
      message: 'ID must be 16 numeric digits or a valid alphanumeric ID (3-32 characters)'
    };
  }
  return { isValid: true, value: clean };
};

export const validateFutureDate = (dateValue, label = 'Expiry date') => {
  if (!dateValue) {
    return { isValid: false, message: `${label} is required` };
  }
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) {
    return { isValid: false, message: `${label} must be a valid date` };
  }
  if (parsed <= new Date()) {
    return { isValid: false, message: `${label} must be in the future` };
  }
  return { isValid: true, value: parsed };
};

export const extractApiErrorMessage = (err, fallback = 'Request failed') => {
  const data = err?.response?.data;
  if (!data) return err?.message || fallback;
  if (Array.isArray(data.errors) && data.errors.length > 0 && data.errors[0]?.message) {
    return data.errors[0].message;
  }
  return data.message || fallback;
};
