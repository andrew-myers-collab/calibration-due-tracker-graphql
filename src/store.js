'use strict';
// The store is one JSON file:
// { registerFile, historyFile, register: [row], history: [row] | null }.
// A row is an object of strings, keyed by CSV column name.

const fs = require('node:fs');
const path = require('node:path');

const SEED_PATH = path.join(__dirname, '..', 'data', 'seed.json');

function readJson(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`cannot read ${file}: ${err.code || err.message}`);
  }
  try {
    return JSON.parse(text.replace(/^﻿/, ''));
  } catch (err) {
    throw new Error(`cannot read ${file}: ${err.message}`);
  }
}

// Load the store. A store file that does not exist yet reads as the seed.
function loadStore(file) {
  const data = fs.existsSync(file) ? readJson(file) : readJson(SEED_PATH);
  if (!data || !Array.isArray(data.register)
    || !(data.history == null || Array.isArray(data.history))) {
    throw new Error(`cannot read ${file}: not a store (needs a register array)`);
  }
  return {
    registerFile: data.registerFile || 'register.csv',
    historyFile: data.historyFile || 'history.csv',
    register: data.register,
    history: data.history == null ? null : data.history,
  };
}

// Write the store atomically: write a temporary file, then rename it.
function saveStore(file, store) {
  const data = {
    registerFile: store.registerFile,
    historyFile: store.historyFile,
    register: store.register,
    history: store.history,
  };
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

function storeInfo(store) {
  return {
    registerRows: store.register.length,
    historyRows: store.history == null ? null : store.history.length,
    registerFile: store.registerFile,
    historyFile: store.historyFile,
  };
}

function loadSeed() {
  return readJson(SEED_PATH);
}

module.exports = { SEED_PATH, loadStore, saveStore, storeInfo, loadSeed };
