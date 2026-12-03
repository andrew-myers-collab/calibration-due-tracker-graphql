#!/usr/bin/env node
'use strict';
// Demo: run the check and due queries on the synthetic seed with today 2026-03-01.
// Print the same text as the original demo. Exit 1 by design (the seed has OVERDUE assets).

const { execute } = require('../src/api');
const { SEED_PATH } = require('../src/store');

const DOCUMENT = `
query Demo($today: String!) {
  check(today: $today) {
    checked errors warnings
    findings { file row id severity assetId message }
  }
  due(today: $today, window: 30) {
    today windowDays
    items { assetId status due daysToDue graceDays owner }
  }
}`;

function text({ check, due }) {
  const lines = [`Checked ${check.checked} assets: ${check.errors} ERROR, ${check.warnings} WARN`];
  for (const f of check.findings) {
    lines.push(`${f.file}:${f.row}: ${f.id} ${f.severity} ${f.assetId}: ${f.message}`);
  }
  lines.push('', `Calibration due (window ${due.windowDays} days, today ${due.today})`);
  for (const a of due.items) {
    lines.push(`  ${a.status.padEnd(10)}${a.assetId}  due ${a.due}  ${String(a.daysToDue).padStart(3)} days`
      + `  grace ${String(a.graceDays).padEnd(4)}${a.owner}`);
  }
  if (!due.items.length) lines.push('  (nothing overdue, in grace, or due soon)');
  return lines.join('\n');
}

async function main() {
  // The seed file is the store. The demo only reads it.
  const { result, exitCode } = await execute(DOCUMENT, {
    storePath: SEED_PATH, variables: { today: '2026-03-01' },
  });
  if (result.errors) {
    console.error(`error: ${result.errors.map((e) => e.message).join('; ')}`);
    return 2;
  }
  console.log(text(result.data));
  return exitCode;
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { text, DOCUMENT };
