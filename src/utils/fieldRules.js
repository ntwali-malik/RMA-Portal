/**
 * Format rules for form fields. Each rule cleans what is typed (`clean`) and returns a
 * message when the value is not acceptable (`check`, '' when fine). Empty values are left to `required`.
 */

/** Today's date as YYYY-MM-DD in the user's own time zone (toISOString would use UTC). */
export function todayIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const digitsOnly = (v) => String(v).replace(/\D/g, '');

/** Accepts 07XXXXXXXX, +250 7XX XXX XXX, 250 7XX… with spaces or dashes; returns 07XXXXXXXX where possible. */
export function cleanRwandaPhone(v) {
  const s = String(v).trim();
  const digits = s.replace(/\D/g, '');
  // Country code typed or pasted: +250…, 00250… or 250…; local numbers always start with 0.
  if (s.startsWith('+') || digits.startsWith('00')) {
    const rest = digits.replace(/^00/, '');
    if (rest.startsWith('250')) return `0${rest.slice(3)}`.slice(0, 10);
    return `+${rest}`.slice(0, 4);
  }
  if (digits.startsWith('250') && digits.length > 3) return `0${digits.slice(3)}`.slice(0, 10);
  return digits.slice(0, 10);
}

export const FIELD_RULES = {
  tin: {
    clean: (v) => digitsOnly(v).slice(0, 9),
    check: (v) => (/^\d{9}$/.test(v) ? '' : `TIN must be exactly 9 digits (${v.length} entered).`),
    attrs: { inputMode: 'numeric', maxLength: 9, autoComplete: 'off', placeholder: '9 digits, e.g. 102345678' },
  },
  phone: {
    clean: cleanRwandaPhone,
    check: (v) => {
      if (v.startsWith('+')) return 'Use a Rwanda mobile number: 07XXXXXXXX or +250 7XX XXX XXX.';
      if (v.length !== 10) return `Phone number must be 10 digits, like 0788123456 (${v.length} entered).`;
      if (!/^07[2389]/.test(v)) return 'Use a Rwanda mobile number starting with 072, 073, 078 or 079.';
      return '';
    },
    attrs: { type: 'tel', inputMode: 'tel', maxLength: 16, autoComplete: 'tel', placeholder: '07XXXXXXXX' },
  },
  email: {
    clean: (v) => String(v).replace(/\s/g, ''),
    check: (v) => (/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/.test(v) ? '' : 'Enter a valid email address, like name@example.com.'),
    attrs: { type: 'email', inputMode: 'email', maxLength: 255, autoComplete: 'email', placeholder: 'name@example.com' },
  },
  personName: {
    clean: (v) => String(v).replace(/\s{2,}/g, ' ').replace(/^\s+/, ''),
    check: (v) => {
      if (!/^[\p{L}][\p{L} .'-]*$/u.test(v.trim())) return "Use letters only (spaces, hyphens and apostrophes are allowed).";
      if (v.trim().length < 2) return 'Enter at least 2 letters.';
      return '';
    },
    attrs: { maxLength: 150, autoComplete: 'off' },
  },
  digits: {
    clean: (v) => digitsOnly(v).slice(0, 20),
    check: () => '',
    attrs: { inputMode: 'numeric', maxLength: 20, autoComplete: 'off' },
  },
};

function formatDay(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** A plain-language message for why the browser considers a control invalid. */
export function validityMessage(el) {
  const v = el.validity;
  if (v.valid) return '';
  if (v.customError) return el.validationMessage;
  const isDate = el.type === 'date' || el.type === 'month' || el.type === 'time';
  if (v.valueMissing) {
    if (el.tagName === 'SELECT') return 'Choose an option.';
    if (el.type === 'file') return 'Choose a file.';
    if (el.type === 'checkbox') return 'Tick this box to continue.';
    return isDate ? 'Choose a date.' : 'This field is required.';
  }
  if (v.badInput) return isDate ? 'Enter a complete date.' : 'Enter a number.';
  if (v.typeMismatch) return el.type === 'email' ? FIELD_RULES.email.check('') : 'Check the format.';
  if (v.rangeOverflow) {
    if (el.type === 'date') return el.max === todayIso() ? "The date can't be in the future." : `Choose ${formatDay(el.max)} or earlier.`;
    return `Must be ${Number(el.max).toLocaleString('en-US')} or less.`;
  }
  if (v.rangeUnderflow) {
    if (el.type === 'date') return `Choose ${formatDay(el.min)} or later.`;
    const min = Number(el.min);
    if (min === 0) return "Can't be negative.";
    if (min > 0 && min < 1) return 'Must be more than 0.';
    return `Must be at least ${min.toLocaleString('en-US')}.`;
  }
  if (v.stepMismatch) return el.step === '1' ? 'Use a whole number.' : `Use at most ${(String(el.step).split('.')[1] || '').length} decimal places.`;
  if (v.tooShort) return `Enter at least ${el.minLength} characters.`;
  if (v.tooLong) return `Use at most ${el.maxLength} characters.`;
  if (v.patternMismatch) return el.title || 'Check the format.';
  return el.validationMessage || 'Check this field.';
}
