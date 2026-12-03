'use strict';
// Compute due dates and run checks CAL001 to CAL042.
// Every function takes `today` as an argument. Nothing here reads the system clock.

const { parseDate, addDays, addMonths, diffDays } = require('./dates');

const REQUIRED_FIELDS = ['asset_id', 'description', 'owner', 'interval_months',
  'last_cal_date', 'last_result', 'status'];
const RESULTS = ['pass', 'pass_adjusted', 'fail'];
const STATUSES = ['in_service', 'out_of_service', 'retired'];

// Return the due state. Only in_service assets have one.
function dueState(status, due, graceDays, today, window) {
  if (status !== 'in_service') return null;
  if (today > addDays(due, graceDays)) return 'OVERDUE';
  if (today > due) return 'IN_GRACE';
  const days = diffDays(today, due);
  if (days >= 0 && days <= window) return 'DUE_SOON';
  return 'OK';
}

// Parse a whole number in [low, high]. Return null when it is not valid.
function parseBounded(text, low, high) {
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= low && n <= high ? n : null;
}

// Return the latest history row per asset and the history findings.
// The later file row wins a date tie.
function latestHistory(history, registerIds, histFile) {
  const latest = new Map();
  const findings = [];
  const orphans = new Set();
  history.forEach((h, idx) => {
    const aid = h.asset_id || '';
    const add = (id, message) => findings.push({
      file: histFile, row: idx + 1, id, severity: 'ERROR', asset_id: aid, message,
    });
    if (!aid) return add('CAL001', 'asset_id is missing');
    let date;
    try {
      date = parseDate(h.cal_date || '');
    } catch (err) {
      return add('CAL002', `cal_date: ${err.message}`);
    }
    const result = h.result || '';
    if (!RESULTS.includes(result)) return add('CAL002', `result '${result}' is not allowed`);
    if (!registerIds.has(aid)) {
      if (!orphans.has(aid)) {
        orphans.add(aid);
        add('CAL042', 'history row for an asset_id that is not in the register');
      }
      return undefined;
    }
    const prev = latest.get(aid);
    if (!prev || date >= prev.date) {
      latest.set(aid, { date, result, cert: h.certificate_ref || '' });
    }
    return undefined;
  });
  return { latest, findings };
}

// Check the raw fields of one register row. Return the parsed values and problems.
function readFields(r) {
  const missing = REQUIRED_FIELDS.filter((c) => !r[c]);
  const bad = [];
  const dates = {};
  for (const col of ['last_cal_date', 'next_due_date']) {
    if (!r[col]) continue;
    try {
      dates[col] = parseDate(r[col]);
    } catch (err) {
      bad.push(`${col}: ${err.message}`);
    }
  }
  let interval = 0;
  let grace = 0;
  if (r.interval_months) {
    interval = parseBounded(r.interval_months, 1, 60);
    if (interval === null) bad.push(`interval_months '${r.interval_months}' is not 1-60`);
  }
  if (r.grace_days) {
    grace = parseBounded(r.grace_days, 0, 60);
    if (grace === null) bad.push(`grace_days '${r.grace_days}' is not 0-60`);
  }
  for (const [col, allowed] of [['last_result', RESULTS], ['status', STATUSES]]) {
    if (r[col] && !allowed.includes(r[col])) bad.push(`${col} '${r[col]}' is not allowed`);
  }
  return { missing, bad, dates, interval, grace };
}

// Run all checks. `history` is null when no history is given.
// Return { rows, assets, findings, errors, warnings }.
function evaluate(register, history, today, window = 30,
  regFile = 'register.csv', histFile = 'history.csv') {
  const findings = [];
  const assets = [];
  const seen = new Set();
  const registerIds = new Set(register.map((r) => r.asset_id || ''));
  const hist = history ? latestHistory(history, registerIds, histFile)
    : { latest: new Map(), findings: [] };

  register.forEach((raw, idx) => {
    const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v == null ? '' : String(v)]));
    const row = idx + 1;
    const aid = r.asset_id || '';
    const add = (id, severity, message) => findings.push({
      file: regFile, row, id, severity, asset_id: aid, message,
    });

    const { missing, bad, dates, interval, grace } = readFields(r);
    if (missing.length) add('CAL001', 'ERROR', `required field missing: ${missing.join(', ')}`);
    if (bad.length) add('CAL002', 'ERROR', bad.join('; '));
    const isDup = aid !== '' && seen.has(aid);
    if (aid) seen.add(aid);
    if (missing.length || bad.length) return;

    if (isDup) add('CAL003', 'ERROR', 'duplicate asset_id');
    const regLast = dates.last_cal_date;
    let last = regLast;
    let result = r.last_result;
    let cert = r.certificate_ref || '';
    if (history) {
      const h = hist.latest.get(aid);
      if (!h) {
        add('CAL040', 'ERROR', 'no history row for this asset');
      } else {
        ({ date: last, result, cert } = h);
        if (last !== regLast) {
          add('CAL041', 'WARN',
            `register last_cal_date ${regLast} differs from latest history date ${last}`);
        }
      }
    }
    if (last > today) add('CAL004', 'ERROR', `last_cal_date ${last} is after today ${today}`);

    const status = r.status;
    const due = addMonths(last, interval);
    const graceEnd = addDays(due, grace);
    const days = diffDays(today, due);
    const state = dueState(status, due, grace, today, window);
    if (state === 'OVERDUE') add('CAL010', 'ERROR', `OVERDUE: due ${due}, grace ended ${graceEnd}`);
    else if (state === 'IN_GRACE') add('CAL011', 'WARN', `IN_GRACE: due ${due}, grace ends ${graceEnd}`);
    else if (state === 'DUE_SOON') add('CAL012', 'WARN', `DUE_SOON: due ${due} in ${days} days`);
    if (dates.next_due_date && dates.next_due_date !== due) {
      add('CAL013', 'ERROR', `next_due_date ${dates.next_due_date} differs from computed ${due}`);
    }
    if (result === 'fail' && status === 'in_service' && !r.impact_ref) {
      add('CAL020', 'ERROR', 'failed calibration, asset in service, impact_ref is empty');
    }
    if (!cert) add('CAL021', 'WARN', 'certificate_ref is empty');
    if (status === 'retired' && last >= addMonths(today, -interval)) {
      add('CAL030', 'WARN',
        `retired, but last calibrated ${last} within the last ${interval} months; confirm intent`);
    }

    if (!isDup) {
      assets.push({
        row, asset_id: aid, description: r.description, location: r.location || '',
        owner: r.owner, interval_months: interval, grace_days: grace,
        last_cal_date: last, last_result: result, certificate_ref: cert,
        impact_ref: r.impact_ref || '', status, due, grace_end: graceEnd,
        days_to_due: days, state,
      });
    }
  });

  const all = findings.concat(hist.findings);
  return {
    rows: register.length,
    assets,
    findings: all,
    errors: all.filter((f) => f.severity === 'ERROR').length,
    warnings: all.filter((f) => f.severity === 'WARN').length,
  };
}

module.exports = { evaluate, dueState };
