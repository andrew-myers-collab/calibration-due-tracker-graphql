'use strict';
// Entry points: bin/run.js exit codes, bin/demo.js, and bin/serve.js over HTTP.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createServer } = require('../bin/serve');
const { ROOT, tempStore, query } = require('./helpers');

function node(script, args) {
  return spawnSync(process.execPath, [path.join(ROOT, 'bin', script), ...args], { encoding: 'utf8' });
}

test('run.js: exit 1 with OVERDUE, 0 when clean, 2 on an input error', () => {
  const store = tempStore();
  const doc = '{ due { items { assetId } } }';
  const overdue = node('run.js', ['--query', doc, '--store', store, '--today', '2026-03-01']);
  assert.equal(overdue.status, 1, overdue.stderr);
  assert.equal(JSON.parse(overdue.stdout).data.due.items[0].assetId, 'DEMO-CAL-004');
  assert.equal(node('run.js', ['--query', doc, '--store', store, '--today', '2025-01-01']).status, 0);
  const bad = node('run.js', ['--query', doc, '--store', store, '--today', '2025-1-1']);
  assert.equal(bad.status, 2);
  assert.equal(JSON.parse(bad.stdout).errors[0].extensions.code, 'INPUT_ERROR');
});

test('run.js: variables and a query file; usage errors exit 2', () => {
  const store = tempStore();
  const file = path.join(ROOT, 'tests', 'queries', 'schedule.graphql');
  const r = node('run.js', ['--query-file', file, '--variables', '{"month":"2026-03"}',
    '--store', store, '--today', '2026-03-01']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).data.schedule.items.length, 3);
  assert.equal(node('run.js', ['--store', store]).status, 2);
  assert.equal(node('run.js', ['--query', '{ x }', '--variables', '{bad']).status, 2);
  const unknown = node('run.js', ['--nope']);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /^error: /);
});

test('demo.js exits 1 by design and prints the summary line', () => {
  const r = node('demo.js', []);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /^Checked 24 assets: 10 ERROR, 8 WARN/);
});

test('serve.js: POST /graphql on port 0 answers a query; other routes refuse', async () => {
  const server = createServer({ storePath: tempStore(), today: '2026-03-01' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');
  const url = `http://127.0.0.1:${port}/graphql`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: query('due'), variables: { window: 30 } }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.due.today, '2026-03-01');
    assert.equal(body.data.due.counts.overdue, 3);
    assert.equal((await fetch(url)).status, 405);
    assert.equal((await fetch(`http://127.0.0.1:${port}/other`, { method: 'POST' })).status, 404);
    assert.equal((await fetch(url, { method: 'POST', body: '{bad' })).status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
