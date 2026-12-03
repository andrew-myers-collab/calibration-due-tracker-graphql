'use strict';
// Test helpers: temporary stores, query documents, and key conversion for golden files.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execute } = require('../src/api');

const ROOT = path.join(__dirname, '..');
const GOLDEN = path.join(ROOT, 'golden');

function query(name) {
  return fs.readFileSync(path.join(__dirname, 'queries', `${name}.graphql`), 'utf8');
}

// Return a path for a store file in a new temporary folder.
function tempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caltrack-gql-'));
  return path.join(dir, 'store.json');
}

// Golden JSON uses snake_case and UPPER keys. The schema uses camelCase.
function camelKey(key) {
  return key.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function camelize(value) {
  if (Array.isArray(value)) return value.map(camelize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [camelKey(k), camelize(v)]));
  }
  return value;
}

// Import register and history CSV text into a new store. Return the store path.
async function storeFromCsv(register, history, registerFile = 'register.csv', historyFile = 'history.csv') {
  const storePath = tempStore();
  const { result } = await execute(query('import'), {
    storePath, variables: { register, history, registerFile, historyFile },
  });
  if (result.errors) throw new Error(result.errors[0].message);
  return storePath;
}

// One register row in CSV form, the same clean row as the original tests use.
const HEADER = 'asset_id,description,location,owner,interval_months,grace_days,last_cal_date,'
  + 'last_result,certificate_ref,impact_ref,status,next_due_date';

function reg(over = {}) {
  const row = {
    asset_id: 'T-1', description: 'Test gauge', location: 'Lab', owner: 'QA Lab Lead',
    interval_months: '12', grace_days: '0', last_cal_date: '2025-10-01', last_result: 'pass',
    certificate_ref: 'CERT-T-1', impact_ref: '', status: 'in_service', next_due_date: '',
    ...over,
  };
  return row;
}

function hist(assetId = 'T-1', calDate = '2025-10-01', result = 'pass', cert = 'CERT-T-1') {
  return { asset_id: assetId, cal_date: calDate, result, certificate_ref: cert };
}

module.exports = {
  ROOT, GOLDEN, query, tempStore, camelize, storeFromCsv, HEADER, reg, hist,
};
