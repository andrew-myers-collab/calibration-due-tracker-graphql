#!/usr/bin/env node
'use strict';
// Run one GraphQL document against the store and print the JSON result.
// Usage: node bin/run.js --query '<document>' [--variables '<json>'] [--store <file>] [--today <date>]
// Exit code: 0 clean, 1 ERROR finding or OVERDUE asset, 2 usage or input error.

const fs = require('node:fs');
const { execute } = require('../src/api');
const { parseOptions, systemToday } = require('./options');

async function main() {
  const opts = parseOptions(process.argv.slice(2), {
    query: { type: 'string' },
    'query-file': { type: 'string' },
    variables: { type: 'string' },
  });
  let source = opts.query;
  if (source == null && opts['query-file'] != null) {
    try {
      source = fs.readFileSync(opts['query-file'], 'utf8');
    } catch (err) {
      console.error(`error: cannot read ${opts['query-file']}: ${err.code || err.message}`);
      return 2;
    }
  }
  if (source == null) {
    console.error('error: give --query <document> or --query-file <file>');
    return 2;
  }
  let variables;
  try {
    variables = opts.variables == null ? undefined : JSON.parse(opts.variables);
  } catch (err) {
    console.error(`error: --variables is not JSON: ${err.message}`);
    return 2;
  }
  const { result, exitCode } = await execute(source, {
    variables, storePath: opts.store, today: opts.today ?? systemToday(),
  });
  console.log(JSON.stringify(result, null, 2));
  return exitCode;
}

main().then((code) => { process.exitCode = code; });
