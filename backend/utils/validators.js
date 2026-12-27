const TIME_SLOTS = ['09:00', '11:00', '14:00', '16:00', '18:00', '20:00'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && EMAIL_REGEX.test(email.trim());
}

function isValidHttpUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null || String(rawUrl).trim() === '') {
    return true;
  }
  const str = String(rawUrl).trim();
  if (str.length > 1024) return false;
  if (str.startsWith('/')) return !str.startsWith('//');
  try {
    const parsed = new URL(str);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr.trim())) {
    return false;
  }
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isTodayOrFuture(dateStr) {
  if (!isValidDateString(dateStr)) return false;
  const now = new Date();
  const todayLocal = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-');
  return dateStr.trim() >= todayLocal;
}

function isValidTimeString(timeStr) {
  return typeof timeStr === 'string' && TIME_REGEX.test(timeStr.trim());
}

function cleanText(val, maxLen = 500) {
  if (val === undefined || val === null) return '';
  return String(val).trim().slice(0, maxLen);
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

module.exports = {
  TIME_SLOTS,
  isValidEmail,
  isValidHttpUrl,
  isValidDateString,
  isTodayOrFuture,
  isValidTimeString,
  cleanText,
  slugify
};
