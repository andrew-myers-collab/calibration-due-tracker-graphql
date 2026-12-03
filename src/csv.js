'use strict';
// Read CSV text into row objects. Used by the importCsv mutation and by the seed.

const REGISTER_COLS = [
  'asset_id', 'description', 'location', 'owner', 'interval_months',
  'grace_days', 'last_cal_date', 'last_result', 'certificate_ref',
  'impact_ref', 'status', 'next_due_date',
];
// next_due_date is optional as a column. Every other column must exist.
const REGISTER_REQUIRED = REGISTER_COLS.filter((c) => c !== 'next_due_date');
const HISTORY_COLS = ['asset_id', 'cal_date', 'result', 'certificate_ref'];

// Split CSV text into records of raw cells. Quotes follow RFC 4180.
function parseRecords(text) {
  const records = [];
  let record = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const src = text.replace(/^﻿/, '');
  const endCell = () => { record.push(cell); cell = ''; };
  const endRecord = () => { endCell(); records.push(record); record = []; };
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 2; continue; }
      if (ch === '"') { quoted = false; i += 1; continue; }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') endCell();
    else if (ch === '\r' && src[i + 1] === '\n') { endRecord(); i += 1; }
    else if (ch === '\n' || ch === '\r') endRecord();
    else cell += ch;
    i += 1;
  }
  if (quoted) throw new Error('unexpected end of data');
  if (cell !== '' || record.length > 0) endRecord();
  return records;
}

// Return stripped row objects. Skip blank lines. Throw on a missing column.
function readTable(text, required, name) {
  let records;
  try {
    records = parseRecords(String(text));
  } catch (err) {
    throw new Error(`cannot read ${name}: ${err.message}`);
  }
  const header = (records.shift() || []).map((c) => c.trim());
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`${name}: missing column: ${missing.join(', ')}`);
  return records
    .filter((raw) => raw.some((c) => c.trim() !== ''))
    .map((raw) => Object.fromEntries(header.map((col, k) => [col, (raw[k] || '').trim()])));
}

module.exports = { REGISTER_COLS, REGISTER_REQUIRED, HISTORY_COLS, readTable };
