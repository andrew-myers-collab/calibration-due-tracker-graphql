'use strict';
// Calendar dates as 'YYYY-MM-DD' strings. Arithmetic uses whole UTC day numbers.
// Nothing in this file reads the system clock.

const DAY_MS = 86400000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(n, width) {
  return String(n).padStart(width, '0');
}

function format(year, month, day) {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

// Parse strict YYYY-MM-DD in the years 1900 to 2100.
// The error texts match those of the original tool.
function parseDate(text) {
  const s = text == null ? '' : String(text);
  if (!DATE_RE.test(s)) throw new Error(`bad date '${s}'`);
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1) throw new Error(`year must be in 1..9999, not ${y}`);
  if (m < 1 || m > 12) throw new Error(`month must be in 1..12, not ${m}`);
  const last = daysInMonth(y, m);
  if (d < 1 || d > last) {
    throw new Error(`day ${d} must be in range 1..${last} for month ${m} in year ${y}`);
  }
  if (y < 1900 || y > 2100) throw new Error(`date out of range '${s}'`);
  return s;
}

function toDays(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

function fromDays(n) {
  const t = new Date(n * DAY_MS);
  return format(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

function addDays(iso, n) {
  return fromDays(toDays(iso) + n);
}

// Days from a to b (b - a).
function diffDays(a, b) {
  return toDays(b) - toDays(a);
}

// Move a date by n months. Use the last day of a shorter target month.
function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return format(year, month, Math.min(d, daysInMonth(year, month)));
}

// Return the first and the last day of a 'YYYY-MM' month.
function monthRange(text) {
  let first;
  try {
    first = parseDate(`${text}-01`);
  } catch {
    throw new Error(`bad month '${text}', use YYYY-MM`);
  }
  const [y, m] = first.split('-').map(Number);
  return [first, format(y, m, daysInMonth(y, m))];
}

module.exports = { parseDate, addDays, addMonths, diffDays, monthRange };
