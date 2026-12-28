const ETHIOPIAN_MONTHS_EN = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagumen'
];

const ETHIOPIAN_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜን'
];

const ETHIOPIAN_EPOCH_JDN = 1724221; // Meskerem 1, Year 1 EC

const toEthiopianDate = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;

  const gYear = d.getUTCFullYear();
  const gMonth = d.getUTCMonth() + 1;
  const gDay = d.getUTCDate();

  const a = Math.floor((14 - gMonth) / 12);
  const y = gYear + 4800 - a;
  const m = gMonth + 12 * a - 3;
  const jdn =
    gDay +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045;

  const daysSinceEpoch = jdn - ETHIOPIAN_EPOCH_JDN;
  const cycles = Math.floor(daysSinceEpoch / 1461);
  const r = ((daysSinceEpoch % 1461) + 1461) % 1461;

  let yearOffset = 0;
  let dayOfYear = r;
  if (r >= 1096) {
    yearOffset = 3;
    dayOfYear = r - 1096;
  } else if (r >= 730) {
    yearOffset = 2;
    dayOfYear = r - 730;
  } else if (r >= 365) {
    yearOffset = 1;
    dayOfYear = r - 365;
  }

  const year = 4 * cycles + yearOffset + 1;
  const month = Math.floor(dayOfYear / 30) + 1;
  const day = (dayOfYear % 30) + 1;

  return {
    year,
    month,
    day,
    monthNameEn: ETHIOPIAN_MONTHS_EN[month - 1] || '',
    monthNameAm: ETHIOPIAN_MONTHS_AM[month - 1] || '',
    formattedEn: `${ETHIOPIAN_MONTHS_EN[month - 1] || ''} ${day}, ${year} EC`,
    formattedAm: `${ETHIOPIAN_MONTHS_AM[month - 1] || ''} ${day}, ${year} ዓ.ም`
  };
};

/**
 * Returns the Ethiopian Calendar monthly period key 'YYYY-MM' (e.g. '2019-03').
 * Pagume (13th month, 5-6 days) is folded into Nehase (month 12) so households
 * do not receive a separate full-month ration for a 5-day transition period.
 */
const getEthiopianPeriodKey = (dateInput = new Date()) => {
  const et = toEthiopianDate(dateInput);
  if (!et) {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  const effectiveMonth = et.month === 13 ? 12 : et.month;
  return `${et.year}-${String(effectiveMonth).padStart(2, '0')}`;
};

/**
 * Returns the start Date (00:00:00 UTC/local) of the current Ethiopian Calendar month
 * (folding Pagumen into Nehase to align with getEthiopianPeriodKey).
 */
const getEthiopianMonthStart = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? new Date(dateInput) : new Date(dateInput);
  const et = toEthiopianDate(d);
  if (!et) {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  }
  const daysBack = et.month === 13 ? 30 + et.day - 1 : et.day - 1;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysBack, 0, 0, 0, 0));
};

module.exports = {
  toEthiopianDate,
  getEthiopianPeriodKey,
  getEthiopianMonthStart,
  ETHIOPIAN_MONTHS_EN,
  ETHIOPIAN_MONTHS_AM
};
