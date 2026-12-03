'use strict';
// Build the executable schema from schema.graphql and run documents against a store.

const fs = require('node:fs');
const path = require('node:path');
const { buildSchema, graphql, GraphQLError } = require('graphql'); // npm install graphql@16.15.0

const { parseDate, monthRange } = require('./dates');
const { readTable, REGISTER_REQUIRED, HISTORY_COLS } = require('./csv');
const { evaluate } = require('./rules');
const { checkReport, dueReport, scheduleReport } = require('./reports');
const { loadStore, saveStore, storeInfo, loadSeed } = require('./store');

const SCHEMA_PATH = path.join(__dirname, '..', 'schema.graphql');
const DEFAULT_STORE = path.join(__dirname, '..', 'data', 'store.json');
const schema = buildSchema(fs.readFileSync(SCHEMA_PATH, 'utf8'));

// The original exits with code 2 for these problems. Here they are GraphQL errors.
function inputError(message) {
  return new GraphQLError(message, { extensions: { code: 'INPUT_ERROR' } });
}

// Run fn and turn a plain Error into an INPUT_ERROR.
function guard(fn) {
  try {
    return fn();
  } catch (err) {
    if (err instanceof GraphQLError) throw err;
    throw inputError(err.message);
  }
}

function resolveToday(args, ctx) {
  const today = args.today != null ? args.today : ctx.today;
  if (today == null) throw inputError('today is required (argument today or option --today)');
  return parseDate(today);
}

function checkWindow(window) {
  if (window == null || window < 0) throw inputError('window must be 0 or more');
  return window;
}

function run(ctx, today, window) {
  const store = loadStore(ctx.storePath);
  return evaluate(store.register, store.history, today, window,
    store.registerFile, store.historyFile);
}

// Keep the highest exit code of the reports in this request.
function record(ctx, report) {
  ctx.exitCode = Math.max(ctx.exitCode, report.exitCode);
  return report;
}

function scheduleRange(args) {
  if (args.month != null && (args.from != null || args.to != null)) {
    throw inputError('use month or from/to, not both');
  }
  if (args.month != null) return monthRange(args.month);
  if (args.from != null && args.to != null) {
    const start = parseDate(args.from);
    const end = parseDate(args.to);
    if (start > end) throw inputError('from is after to');
    return [start, end];
  }
  throw inputError('schedule needs month or both from and to');
}

const root = {
  check: (args, ctx) => guard(() => {
    const today = resolveToday(args, ctx);
    return record(ctx, checkReport(run(ctx, today, checkWindow(args.window)), today));
  }),
  due: (args, ctx) => guard(() => {
    const today = resolveToday(args, ctx);
    const window = checkWindow(args.window);
    return record(ctx, dueReport(run(ctx, today, window).assets, today, window));
  }),
  schedule: (args, ctx) => guard(() => {
    const today = resolveToday(args, ctx);
    const [start, end] = scheduleRange(args);
    // The schedule uses window 0, so DUE_SOON means due today.
    return scheduleReport(run(ctx, today, 0).assets, start, end);
  }),
  generateSample: (args, ctx) => guard(() => {
    const seed = loadSeed();
    saveStore(ctx.storePath, seed);
    return {
      store: storeInfo(loadStore(ctx.storePath)),
      planted: Object.entries(seed.planted).map(([assetId, ids]) => ({ assetId, ids })),
      sampleToday: seed.sampleToday,
    };
  }),
  importCsv: (args, ctx) => guard(() => {
    const store = {
      registerFile: args.registerFile,
      historyFile: args.historyFile,
      register: readTable(args.register, REGISTER_REQUIRED, args.registerFile),
      history: args.history == null ? null
        : readTable(args.history, HISTORY_COLS, args.historyFile),
    };
    saveStore(ctx.storePath, store);
    return storeInfo(store);
  }),
};

// Execute one document. Return { result, exitCode }.
// exitCode follows the original: 2 when there is an error, else 1 when a check
// report has an ERROR or a due report has an OVERDUE asset, else 0.
// The code counts even when the document does not select the exitCode field.
// options: { variables, storePath, today }.
async function execute(source, options = {}) {
  const ctx = {
    storePath: options.storePath || DEFAULT_STORE, today: options.today, exitCode: 0,
  };
  const result = await graphql({
    schema, source, rootValue: root, contextValue: ctx,
    variableValues: options.variables || undefined,
  });
  const exitCode = result.errors && result.errors.length ? 2 : ctx.exitCode;
  return { result, exitCode };
}

module.exports = { schema, execute, DEFAULT_STORE };
