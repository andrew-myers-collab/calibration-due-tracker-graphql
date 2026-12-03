'use strict';
// Compare the port with the JSON output of the original on the files in golden/.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execute } = require('../src/api');
const { text } = require('../bin/demo');
const { GOLDEN, query, tempStore, camelize, storeFromCsv } = require('./helpers');

// GraphQL results use null-prototype objects. Compare plain JSON values.
const plain = (v) => JSON.parse(JSON.stringify(v));

const cases = JSON.parse(fs.readFileSync(path.join(GOLDEN, 'cases.json'), 'utf8'));

function expected(name) {
  return JSON.parse(fs.readFileSync(path.join(GOLDEN, 'expected', `${name}.json`), 'utf8'));
}

function input(file) {
  return fs.readFileSync(path.join(GOLDEN, 'inputs', file), 'utf8');
}

// Turn original command arguments into { command, flags }.
function parse(args) {
  const flags = {};
  for (let i = 1; i < args.length; i += 2) flags[args[i].replace(/^--/, '')] = args[i + 1];
  return { command: args[0], flags };
}

function variables(command, flags) {
  const v = { today: flags.today };
  if (command === 'schedule') return { ...v, month: flags.month, from: flags.from, to: flags.to };
  return { ...v, window: Number(flags.window) };
}

test('golden: at least 3 cases exist', () => {
  assert.ok(cases.length >= 3);
});

for (const c of cases.filter((x) => x.name !== 'demo')) {
  test(`golden: ${c.name}`, async () => {
    const { command, flags } = parse(c.args);
    const storePath = await storeFromCsv(input(flags.register),
      flags.history ? input(flags.history) : undefined, flags.register, flags.history);
    const { result: raw, exitCode } = await execute(query(command), {
      storePath, variables: variables(command, flags),
    });
    const result = plain(raw);
    assert.equal(result.errors, undefined);
    const gold = expected(c.name);
    const { exitCode: reported, ...report } = result.data[command];
    assert.deepEqual(report, camelize(gold.output));
    assert.equal(exitCode, gold.exit_code);
    assert.equal(reported, gold.exit_code);
  });
}

test('golden: demo JSON (check and due on the generated sample)', async () => {
  const storePath = tempStore();
  await execute(query('generate-sample'), { storePath });
  const { result: raw, exitCode } = await execute(query('demo'), {
    storePath, variables: { today: '2026-03-01' },
  });
  const result = plain(raw);
  assert.equal(result.errors, undefined);
  const gold = expected('demo');
  assert.deepEqual(result.data, camelize(gold.output));
  assert.equal(exitCode, gold.exit_code);
});

test('golden: demo text is the same as the original demo text', async () => {
  const storePath = tempStore();
  await execute(query('generate-sample'), { storePath });
  const { DOCUMENT } = require('../bin/demo');
  const { result } = await execute(DOCUMENT, { storePath, variables: { today: '2026-03-01' } });
  const gold = fs.readFileSync(path.join(GOLDEN, 'expected', 'demo.txt'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(`${text(result.data)}\n`, gold);
});
