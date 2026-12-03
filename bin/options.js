'use strict';
// Shared option handling for the entry points. This is the only place that reads the clock.

const { parseArgs } = require('node:util');

// Parse argv. On a usage problem print 'error: <text>' and exit 2, as the original does.
function parseOptions(argv, extra) {
  try {
    const { values } = parseArgs({
      args: argv,
      options: { store: { type: 'string' }, today: { type: 'string' }, ...extra },
      strict: true,
    });
    return values;
  } catch (err) {
    console.error(`error: ${err.message}`);
    process.exit(2);
  }
  return null;
}

// Local calendar date of the system clock, as YYYY-MM-DD.
function systemToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

module.exports = { parseOptions, systemToday };
