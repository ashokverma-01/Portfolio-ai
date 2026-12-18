import { parsePhoneNumberFromString } from 'libphonenumber-js/mobile';

export function normalizeMobile(value) {
  if (typeof value !== 'string' || value.length > 32 || /[^\d+ ()-]/.test(value)) return null;
  let number = value.replace(/[ ()-]/g, '');
  if (/^[6-9]\d{9}$/.test(number)) number = '+91' + number;
  if (/^91[6-9]\d{9}$/.test(number)) number = '+' + number;
  if (!/^\+[1-9]\d{7,14}$/.test(number)) return null;
  if (number.startsWith('+91') && !/^\+91[6-9]\d{9}$/.test(number)) return null;
  const parsed = parsePhoneNumberFromString(number, { extract: false });
  return parsed?.isValid() && parsed.number === number ? parsed.number : null;
}

export function validEmail(value) {
  if (typeof value !== 'string' || value.length > 254 || /[\x00-\x20\x7f]/.test(value)) return false;
  const [local, domain, extra] = value.split('@');
  if (!local || local.length > 64 || !domain || extra !== undefined) return false;
  if (!/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*$/i.test(local)) return false;
  const labels = domain.split('.');
  return labels.length > 1 && /^[a-z]{2,63}$/i.test(labels.at(-1)) &&
    labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export function contactErrors(phone, email) {
  const errors = {};
  if (!phone?.trim()) errors.phone = 'Enter your mobile number.';
  else if (!normalizeMobile(phone)) errors.phone = 'Enter a 10-digit Indian mobile starting with 6–9, or use + and your country code.';
  if (!email?.trim()) errors.email = 'Enter your email address.';
  else if (!validEmail(email.trim())) errors.email = 'Enter a valid email, such as name@example.com.';
  return errors;
}
