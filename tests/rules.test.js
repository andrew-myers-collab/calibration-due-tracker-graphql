'use strict';
// One test per rule ID, on in-memory rows. Today is always 2026-03-01.

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, dueState } = require('../src/rules');
const { reg, hist } = require('./helpers');

const TODAY = '2026-03-01';
const run = (rows, history = null, window = 30) => evaluate(rows, history, TODAY, window);
const ids = (result) => result.findings.map((f) => f.id);

test('a clean row has no findings', () => {
  assert.deepEqual(ids(run([reg()])), []);
});

test('CAL001 required field missing', () => {
  const r = run([reg({ owner: '' })]);
  assert.deepEqual(ids(r), ['CAL001']);
  assert.equal(r.findings[0].message, 'required field missing: owner');
});

test('CAL002 interval, grace, and allowed values', () => {
  for (const bad of ['0', '61', 'abc', '12.5']) {
    assert.deepEqual(ids(run([reg({ interval_months: bad })])), ['CAL002'], bad);
  }
  assert.deepEqual(ids(run([reg({ grace_days: '61' })])), ['CAL002']);
  assert.deepEqual(ids(run([reg({ grace_days: '' })])), []);
  assert.deepEqual(ids(run([reg({ status: 'broken' })])), ['CAL002']);
});

test('CAL002 bad dates, and later checks skip the row', () => {
  assert.deepEqual(ids(run([reg({ last_cal_date: '2025-13-01' })])), ['CAL002']);
  assert.deepEqual(ids(run([reg({ next_due_date: '2026-02-30' })])), ['CAL002']);
  assert.deepEqual(ids(run([reg({ last_cal_date: 'bad', certificate_ref: '' })])), ['CAL002']);
});

test('CAL003 duplicate asset_id flags the later row and drops it from assets', () => {
  const r = run([reg(), reg()]);
  assert.deepEqual(ids(r), ['CAL003']);
  assert.equal(r.findings[0].row, 2);
  assert.equal(r.assets.length, 1);
});

test('CAL004 last_cal_date after today', () => {
  assert.deepEqual(ids(run([reg({ last_cal_date: '2026-03-02' })])), ['CAL004']);
  assert.deepEqual(ids(run([reg({ last_cal_date: '2026-03-01' })])), []);
});

test('CAL010, CAL011, and CAL012 due states', () => {
  const overdue = run([reg({ last_cal_date: '2025-02-01' })]);
  assert.deepEqual(ids(overdue), ['CAL010']);
  assert.equal(overdue.findings[0].severity, 'ERROR');
  const grace = run([reg({ last_cal_date: '2025-02-20', grace_days: '30' })]);
  assert.deepEqual(ids(grace), ['CAL011']);
  assert.equal(grace.findings[0].severity, 'WARN');
  const soon = reg({ last_cal_date: '2025-03-10' });
  assert.deepEqual(ids(run([soon])), ['CAL012']);
  assert.deepEqual(ids(run([soon], null, 5)), []);
});

test('dueState: first match wins, only in_service has a state', () => {
  assert.equal(dueState('in_service', '2026-03-01', 0, '2026-03-01', 0), 'DUE_SOON');
  assert.equal(dueState('in_service', '2026-02-20', 9, '2026-03-01', 30), 'IN_GRACE');
  assert.equal(dueState('in_service', '2026-02-20', 8, '2026-03-01', 30), 'OVERDUE');
  assert.equal(dueState('in_service', '2026-04-01', 0, '2026-03-01', 30), 'OK');
  assert.equal(dueState('retired', '2020-01-01', 0, '2026-03-01', 30), null);
});

test('CAL013 next_due_date differs from computed', () => {
  assert.deepEqual(ids(run([reg({ next_due_date: '2026-11-01' })])), ['CAL013']);
  assert.deepEqual(ids(run([reg({ next_due_date: '2026-10-01' })])), []);
});

test('CAL020 failed calibration in service without impact_ref', () => {
  assert.deepEqual(ids(run([reg({ last_result: 'fail' })])), ['CAL020']);
  assert.deepEqual(ids(run([reg({ last_result: 'fail', impact_ref: 'IMPACT-T-1' })])), []);
  assert.deepEqual(ids(run([reg({ last_result: 'fail', status: 'out_of_service' })])), []);
});

test('CAL021 certificate_ref empty', () => {
  const r = run([reg({ certificate_ref: '' })]);
  assert.deepEqual(ids(r), ['CAL021']);
  assert.equal(r.findings[0].severity, 'WARN');
});

test('CAL030 retired but calibrated recently', () => {
  assert.deepEqual(ids(run([reg({ status: 'retired', last_cal_date: '2025-12-01' })])), ['CAL030']);
  assert.deepEqual(ids(run([reg({ status: 'retired', last_cal_date: '2025-02-28' })])), []);
});

test('CAL040 no history row, only when history is given', () => {
  assert.deepEqual(ids(run([reg()], [hist('OTHER')])), ['CAL040', 'CAL042']);
  assert.deepEqual(ids(run([reg()], [hist()])), []);
  assert.deepEqual(ids(run([reg()], null)), []);
});

test('CAL041 register date differs from latest history; history wins', () => {
  const r = run([reg()], [hist('T-1', '2025-11-01')]);
  assert.deepEqual(ids(r), ['CAL041']);
  assert.equal(r.assets[0].due, '2026-11-01');
});

test('CAL042 one finding per orphan id, in the history file', () => {
  const r = run([reg()], [hist(), hist('GHOST'), hist('GHOST', '2024-01-01')]);
  assert.deepEqual(ids(r), ['CAL042']);
  assert.equal(r.findings[0].asset_id, 'GHOST');
  assert.equal(r.findings[0].file, 'history.csv');
});

test('history: a date tie goes to the later file row; bad rows get CAL001 and CAL002', () => {
  const r = run([reg()], [hist('T-1', '2025-10-01', 'pass', 'A'), hist('T-1', '2025-10-01', 'pass', ''),
    hist('', '2025-01-01'), hist('T-1', 'bad'), hist('T-1', '2025-01-01', 'maybe')]);
  assert.deepEqual(ids(r), ['CAL021', 'CAL001', 'CAL002', 'CAL002']);
  assert.equal(r.assets[0].certificate_ref, '');
});
