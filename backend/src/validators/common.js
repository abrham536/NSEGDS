const { z } = require('zod');
const mongoose = require('mongoose');

/**
 * Escapes special regular expression characters in user-provided search strings
 * to prevent regex syntax errors or ReDoS.
 */
const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Validates a required MongoDB ObjectId string.
 */
const objectIdSchema = (label = 'ID') =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a valid identifier string`
    })
    .trim()
    .refine(val => mongoose.Types.ObjectId.isValid(val), {
      message: `Invalid ${label} format`
    });

/**
 * Validates an optional MongoDB ObjectId string (treats '' or null/undefined as undefined).
 */
const optionalObjectIdSchema = (label = 'ID') =>
  z.preprocess(
    val => (val === '' || val === null ? undefined : val),
    objectIdSchema(label).optional()
  );

/**
 * Ethiopian phone number validator.
 * Accepts +2519XXXXXXXX, 2519XXXXXXXX, 09XXXXXXXX, +2517XXXXXXXX, 07XXXXXXXX
 * (ignoring spaces or hyphens).
 */
const ETH_PHONE_REGEX = /^(\+?251|0)[79]\d{8}$/;

const normalizePhone = val => String(val || '').replace(/[\s-]+/g, '').trim();

const ethiopianPhoneSchema = (label = 'Phone number') =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a string`
    })
    .transform(normalizePhone)
    .refine(val => ETH_PHONE_REGEX.test(val), {
      message: `${label} must be a valid Ethiopian phone number (e.g. 0911223344 or +251911223344)`
    });

const optionalEthiopianPhoneSchema = (label = 'Phone number') =>
  z.preprocess(
    val => (val === '' || val === null ? undefined : val),
    ethiopianPhoneSchema(label).optional()
  );

/**
 * Optional email validator (treats '' or null/undefined as undefined).
 */
const optionalEmailSchema = z.preprocess(
  val => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z.string().trim().email('Please enter a valid email address').max(120).optional()
);

/**
 * Ethiopian household phone number:
 * - 10 digits starting with 09 or 07 (e.g. 0911223344)
 * - OR +251 followed by 9 or 7 and 8 digits (e.g. +251911223344)
 * Normalized to canonical 10-digit 09/07XXXXXXXX form so duplicates are caught across formats.
 */
const STRICT_10_DIGIT_PHONE_REGEX = /^0[79]\d{8}$/;
const HOUSEHOLD_PHONE_REGEX = /^(?:0[79]\d{8}|\+251[79]\d{8})$/;

const normalizeHouseholdPhone = val => {
  const clean = String(val || '').replace(/[\s-]+/g, '').trim();
  if (/^\+251[79]\d{8}$/.test(clean)) {
    return '0' + clean.slice(4);
  }
  return clean;
};

const householdPhoneSchema = (label = 'Phone number') =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a string`
    })
    .transform(val => String(val || '').replace(/[\s-]+/g, '').trim())
    .refine(val => HOUSEHOLD_PHONE_REGEX.test(val), {
      message: `${label} must be 10 digits starting with 09 or 07, or +2519/+2517 (e.g. 0911223344 or +251911223344)`
    })
    .transform(normalizeHouseholdPhone);

const optionalHouseholdPhoneSchema = (label = 'Phone number') =>
  z.preprocess(
    val => (val === '' || val === null ? undefined : val),
    householdPhoneSchema(label).optional()
  );

/**
 * Strict 16-digit numeric Ethiopian National ID (Fayda).
 * Only digits are accepted.
 */
const fayda16DigitSchema = (label = 'National ID (Fayda)') =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a string`
    })
    .trim()
    .refine(val => /^\d+$/.test(val), {
      message: `${label} must contain numbers only (no letters or symbols)`
    })
    .refine(val => val.length === 16, {
      message: `${label} must be exactly 16 numeric digits (e.g. 1234567890123456)`
    });

/**
 * Validates Dependent ID (16-digit numeric National ID or alphanumeric Birth Certificate / Kebele ID).
 * Rejects numeric IDs that are not 16 digits.
 */
const ALPHANUMERIC_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9\-_/]{2,31}$/;

const beneficiaryIdNumberSchema = (label = 'ID number') =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a string`
    })
    .trim()
    .min(1, `${label} is required`)
    .superRefine((val, ctx) => {
      if (/^\d+$/.test(val) && val.length !== 16) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Ethiopian National ID (Fayda / ፋይዳ) must consist of exactly 16 numeric digits (e.g. 1234567890123456).'
        });
        return;
      }
      if (!/^\d{16}$/.test(val) && !ALPHANUMERIC_ID_REGEX.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be 16 numeric digits or a valid alphanumeric ID (3-32 characters: letters, numbers, -, _, /)`
        });
      }
    });

/**
 * Finite positive number (> 0), rejecting empty strings, booleans, NaN, and Infinity.
 */
const toFiniteNumber = val => {
  if (val === '' || val === null || val === undefined || typeof val === 'boolean') {
    return undefined;
  }
  const num = Number(val);
  return Number.isFinite(num) ? num : NaN;
};

const positiveNumberSchema = (label = 'Value') =>
  z.preprocess(
    toFiniteNumber,
    z
      .number({
        required_error: `${label} is required`,
        invalid_type_error: `${label} must be a valid number`
      })
      .refine(n => n > 0, {
        message: `${label} must be greater than zero`
      })
  );

/**
 * Finite non-negative number (>= 0), rejecting empty strings, booleans, NaN, and Infinity.
 */
const nonNegativeNumberSchema = (label = 'Value') =>
  z.preprocess(
    toFiniteNumber,
    z
      .number({
        required_error: `${label} is required`,
        invalid_type_error: `${label} must be a valid number`
      })
      .refine(n => n >= 0, {
        message: `${label} cannot be negative`
      })
  );

/**
 * Valid calendar date string or Date object.
 */
const validDateSchema = (label = 'Date') =>
  z.preprocess(
    val => (val instanceof Date ? val : typeof val === 'string' || typeof val === 'number' ? new Date(val) : val),
    z
      .date({
        required_error: `${label} is required`,
        invalid_type_error: `${label} must be a valid date`
      })
      .refine(d => !Number.isNaN(d.getTime()), {
        message: `${label} must be a valid date`
      })
  );

const idParamSchema = z.object({
  id: objectIdSchema('ID')
});

/**
 * Validates human names (supports Latin and Ethiopic/Amharic letters, spaces, hyphens, apostrophes, dots).
 * Rejects numbers-only or punctuation-only strings.
 */
const PERSON_NAME_CHARS_REGEX = /^[\p{L}\s.'-]+$/u;

const personNameSchema = (label = 'Name') =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a string`
    })
    .trim()
    .min(2, `${label} must be at least 2 characters`)
    .max(120, `${label} must be under 120 characters`)
    .refine(val => /\p{L}/u.test(val) && PERSON_NAME_CHARS_REGEX.test(val), {
      message: `${label} must contain letters and cannot consist of numbers or invalid symbols`
    });

module.exports = {
  escapeRegex,
  objectIdSchema,
  optionalObjectIdSchema,
  ethiopianPhoneSchema,
  optionalEthiopianPhoneSchema,
  householdPhoneSchema,
  optionalHouseholdPhoneSchema,
  fayda16DigitSchema,
  optionalEmailSchema,
  beneficiaryIdNumberSchema,
  personNameSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema,
  validDateSchema,
  idParamSchema,
  ETH_PHONE_REGEX,
  STRICT_10_DIGIT_PHONE_REGEX,
  HOUSEHOLD_PHONE_REGEX,
  normalizeHouseholdPhone
};
