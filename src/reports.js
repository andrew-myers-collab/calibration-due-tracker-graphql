'use strict';
// Shape the result of evaluate() into the report types of schema.graphql.

const ORDER = { OVERDUE: 0, IN_GRACE: 1, DUE_SOON: 2 };

function finding(f) {
  return {
    file: f.file, row: f.row, id: f.id, severity: f.severity,
    assetId: f.asset_id, message: f.message,
  };
}

function checkReport(result, today) {
  return {
    today,
    checked: result.rows,
    errors: result.errors,
    warnings: result.warnings,
    findings: result.findings.map(finding),
    exitCode: result.errors > 0 ? 1 : 0,
  };
}

// OVERDUE, IN_GRACE, and DUE_SOON assets in report order.
function dueItems(assets) {
  return assets
    .filter((a) => a.state in ORDER)
    .sort((a, b) => ORDER[a.state] - ORDER[b.state]
      || cmp(a.due, b.due) || cmp(a.asset_id, b.asset_id));
}

// Code-point order, the same as a plain string sort.
function cmp(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function counts(assets) {
  const c = { OVERDUE: 0, IN_GRACE: 0, DUE_SOON: 0, OK: 0, out_of_service: 0, retired: 0 };
  for (const a of assets) c[a.state || a.status] += 1;
  return {
    overdue: c.OVERDUE, inGrace: c.IN_GRACE, dueSoon: c.DUE_SOON, ok: c.OK,
    outOfService: c.out_of_service, retired: c.retired,
  };
}

function dueReport(assets, today, window) {
  const items = dueItems(assets);
  return {
    today,
    windowDays: window,
    counts: counts(assets),
    items: items.map((a) => ({
      assetId: a.asset_id, status: a.state, due: a.due, daysToDue: a.days_to_due,
      graceDays: a.grace_days, graceEnd: a.grace_end, owner: a.owner,
      description: a.description,
    })),
    exitCode: items.some((a) => a.state === 'OVERDUE') ? 1 : 0,
  };
}

// Non-retired assets with a due date in [start, end], by due date.
function scheduleReport(assets, start, end) {
  const items = assets
    .filter((a) => a.status !== 'retired' && a.due >= start && a.due <= end)
    .sort((a, b) => cmp(a.due, b.due) || cmp(a.asset_id, b.asset_id));
  return {
    from: start,
    to: end,
    items: items.map((a) => ({
      assetId: a.asset_id, due: a.due, status: a.state || a.status.toUpperCase(),
      location: a.location, owner: a.owner, description: a.description,
    })),
    exitCode: 0,
  };
}

module.exports = { checkReport, dueReport, scheduleReport, dueItems };
