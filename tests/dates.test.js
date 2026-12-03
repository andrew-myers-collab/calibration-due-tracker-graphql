'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDate, addMonths, addDays, diffDays, monthRange } = require('../src/dates');

test('addMonths clamps to the last day of a shorter month', () => {
  assert.equal(addMonths('2025-08-31', 6), '2026-02-28');
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2025-03-15', -12), '2024-03-15');
  assert.equal(addMonths('2025-01-15', -1), '2024-12-15');
  assert.equal(addMonths('2025-10-01', 60), '2030-10-01');
});

test('parseDate accepts strict YYYY-MM-DD only', () => {
  assert.equal(parseDate('2026-03-01'), '2026-03-01');
  assert.throws(() => parseDate('2025/10/01'), { message: "bad date '2025/10/01'" });
  assert.throws(() => parseDate('2025-1-01'), { message: "bad date '2025-1-01'" });
  assert.throws(() => parseDate(''), { message: "bad date ''" });
});

test('parseDate gives the same texts as the original for impossible dates', () => {
  assert.throws(() => parseDate('2025-13-01'), { message: 'month must be in 1..12, not 13' });
  assert.throws(() => parseDate('2025-02-30'),
    { message: 'day 30 must be in range 1..28 for month 2 in year 2025' });
  assert.throws(() => parseDate('0000-01-01'), { message: 'year must be in 1..9999, not 0' });
  assert.throws(() => parseDate('1899-12-31'), { message: "date out of range '1899-12-31'" });
  assert.throws(() => parseDate('2101-01-01'), { message: "date out of range '2101-01-01'" });
});

test('day arithmetic crosses months and leap years', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(diffDays('2026-03-01', '2025-12-01'), -90);
  assert.equal(diffDays('2026-03-01', '2026-03-30'), 29);
});

test('monthRange gives the first and the last day', () => {
  assert.deepEqual(monthRange('2026-02'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(monthRange('2024-02'), ['2024-02-01', '2024-02-29']);
  assert.throws(() => monthRange('2026-13'), { message: "bad month '2026-13', use YYYY-MM" });
});
