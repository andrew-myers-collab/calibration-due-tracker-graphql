'use strict';
// Schema, mutations, input errors, and the store.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isObjectType, isEnumType } = require('graphql');
const { schema, execute } = require('../src/api');
const { query, tempStore, storeFromCsv, HEADER, reg } = require('./helpers');
const { readTable, REGISTER_REQUIRED } = require('../src/csv');

const plain = (v) => JSON.parse(JSON.stringify(v));
const csvRow = (r) => Object.values(r).join(',');

test('schema: every type, field, argument, and enum value has a description', () => {
  for (const type of Object.values(schema.getTypeMap())) {
    if (type.name.startsWith('__') || !type.astNode) continue;
    assert.ok(type.description || ['Query', 'Mutation'].includes(type.name), type.name);
    if (isObjectType(type)) {
      for (const field of Object.values(type.getFields())) {
        assert.ok(field.description, `${type.name}.${field.name}`);
        for (const arg of field.args) assert.ok(arg.description, `${type.name}.${field.name}(${arg.name})`);
      }
    }
    if (isEnumType(type)) {
      for (const v of type.getValues()) assert.ok(v.description, `${type.name}.${v.name}`);
    }
  }
});

test('generateSample writes the seed and returns the planted IDs', async () => {
  const storePath = tempStore();
  const { result } = await execute(query('generate-sample'), { storePath });
  const data = plain(result.data).generateSample;
  assert.deepEqual(data.store, {
    registerRows: 24, historyRows: 58, registerFile: 'register.csv', historyFile: 'history.csv',
  });
  assert.equal(data.sampleToday, '2026-03-01');
  assert.equal(data.planted.length, 18);
  assert.ok(fs.existsSync(storePath));
});

test('sample: the check finds exactly the planted IDs for each asset', async () => {
  const storePath = tempStore();
  const { result: gen } = await execute(query('generate-sample'), { storePath });
  const planted = Object.fromEntries(plain(gen.data).generateSample.planted.map((p) => [p.assetId, p.ids]));
  const { result } = await execute(query('check'), { storePath, variables: { today: '2026-03-01' } });
  const found = {};
  for (const f of result.data.check.findings) (found[f.assetId] ||= []).push(f.id);
  assert.deepEqual(found, planted);
});

test('importCsv stores rows; no history means historyRows null and no CAL040', async () => {
  const storePath = tempStore();
  const register = `${HEADER}\n${csvRow(reg())}\n\n${csvRow(reg({ asset_id: 'T-2' }))}\n`;
  const { result } = await execute(query('import'), { storePath, variables: { register } });
  assert.deepEqual(plain(result.data).importCsv,
    { registerRows: 2, historyRows: null, registerFile: 'register.csv', historyFile: 'history.csv' });
  const { result: check } = await execute(query('check'), { storePath, variables: { today: '2026-03-01' } });
  assert.equal(check.data.check.findings.length, 0);
});

test('importCsv: a missing column is an INPUT_ERROR and the store does not change', async () => {
  const storePath = await storeFromCsv(`${HEADER}\n${csvRow(reg())}\n`);
  const before = fs.readFileSync(storePath, 'utf8');
  const { result, exitCode } = await execute(query('import'), {
    storePath, variables: { register: 'asset_id,description\nX,Y\n', registerFile: 'bad.csv' },
  });
  assert.equal(result.errors[0].extensions.code, 'INPUT_ERROR');
  assert.match(result.errors[0].message, /^bad\.csv: missing column: location, owner/);
  assert.equal(exitCode, 2);
  assert.equal(fs.readFileSync(storePath, 'utf8'), before);
});

test('CSV reader: quotes, BOM, CRLF, and stripped cells', () => {
  const text = '﻿asset_id,description,location,owner,interval_months,grace_days,last_cal_date,'
    + 'last_result,certificate_ref,impact_ref,status\r\n A-1 ,"Gauge, ""big""",Lab,QA,12,,2025-01-01,pass,C,,in_service\r\n';
  const rows = readTable(text, REGISTER_REQUIRED, 'r.csv');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].asset_id, 'A-1');
  assert.equal(rows[0].description, 'Gauge, "big"');
  assert.equal(rows[0].next_due_date, undefined);
});

test('input errors have extensions.code INPUT_ERROR', async () => {
  const storePath = tempStore();
  const cases = [
    ['{ due(today: "2026-02-30") { exitCode } }', /day 30 must be in range/],
    ['{ due(today: "2026-03-01", window: -1) { exitCode } }', /window must be 0 or more/],
    ['{ schedule(today: "2026-03-01") { from } }', /needs month or both from and to/],
    ['{ schedule(today: "2026-03-01", month: "2026-03", from: "2026-03-01") { from } }', /not both/],
    ['{ schedule(today: "2026-03-01", from: "2026-04-01", to: "2026-03-01") { from } }', /from is after to/],
    ['{ schedule(today: "2026-03-01", month: "2026-3") { from } }', /bad month/],
    ['{ check { exitCode } }', /today is required/],
  ];
  for (const [doc, msg] of cases) {
    const { result, exitCode } = await execute(doc, { storePath });
    assert.equal(result.errors.length, 1, doc);
    assert.equal(result.errors[0].extensions.code, 'INPUT_ERROR', doc);
    assert.match(result.errors[0].message, msg, doc);
    assert.equal(exitCode, 2);
  }
});

test('a store that is not JSON is an INPUT_ERROR', async () => {
  const storePath = tempStore();
  fs.writeFileSync(storePath, 'not json');
  const { result } = await execute('{ check(today: "2026-03-01") { errors } }', { storePath });
  assert.equal(result.errors[0].extensions.code, 'INPUT_ERROR');
  assert.match(result.errors[0].message, /cannot read/);
});

test('today: the argument wins over the entry point default', async () => {
  const storePath = tempStore();
  const doc = '{ a: due { today } b: due(today: "2026-01-01") { today } }';
  const { result } = await execute(doc, { storePath, today: '2026-03-01' });
  assert.deepEqual(plain(result.data), { a: { today: '2026-03-01' }, b: { today: '2026-01-01' } });
});

test('exit code counts even when exitCode is not selected', async () => {
  const storePath = tempStore();
  const overdue = await execute('{ due(today: "2026-03-01") { windowDays } }', { storePath });
  assert.equal(overdue.exitCode, 1);
  const clean = await execute('{ due(today: "2025-01-01") { windowDays } }', { storePath });
  assert.equal(clean.exitCode, 0);
  const schedule = await execute('{ schedule(today: "2025-01-01", month: "2026-03") { from } }', { storePath });
  assert.equal(schedule.exitCode, 0);
});

test('a missing store reads as the seed and is not created by a query', async () => {
  const storePath = tempStore();
  const { result } = await execute('{ check(today: "2026-03-01") { checked } }', { storePath });
  assert.equal(result.data.check.checked, 24);
  assert.equal(fs.existsSync(storePath), false);
  assert.equal(path.basename(storePath), 'store.json');
});
