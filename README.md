# calibration-due-tracker-graphql

[![ci](https://github.com/andrew-myers-collab/calibration-due-tracker-graphql/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/calibration-due-tracker-graphql/actions/workflows/ci.yml)

Measuring equipment must be calibrated at set intervals, and a missed due date is easy to miss in a spreadsheet. This project is a GraphQL port of the Python tool `calibration-due-tracker`. It keeps an equipment register and an optional calibration history in one JSON store. Queries compute each due date with per-asset grace days, list what is overdue, in grace, or due soon, and check the register for bad dates, duplicates, and failed calibrations that stay in service. The interface is `schema.graphql`. The resolvers run on Node 22 with one dependency, `graphql`.

## Quick start

```
npm ci
npm run demo
node bin/run.js --today 2026-03-01 --query '{ due(window: 30) { counts { overdue inGrace dueSoon } items { assetId status due daysToDue } } }'
node bin/serve.js --port 4000
node --test
```

`npm run demo` runs the check and due queries on the synthetic seed with today 2026-03-01 and prints the same text as the original demo. It exits 1 by design, because the seed has OVERDUE assets.

## Entry points

- `node bin/run.js --query '<document>' [--variables '<json>'] [--store <file>] [--today <date>]` prints the GraphQL result as JSON. `--query-file <file>` reads the document from a file.
- `node bin/serve.js --port <n> [--store <file>] [--today <date>]` serves `POST /graphql` with a JSON body `{ "query": ..., "variables": ... }`. It binds 127.0.0.1 only. Port 0 picks a free port.
- `--store` defaults to `data/store.json`. A store file that does not exist reads as the seed (`data/seed.json`). Only the mutations write the store.
- `--today` sets the default for the `today` argument. Without it, the entry point uses the system date. The resolvers never read the clock.

Exit codes of `bin/run.js` are those of the original: 1 when a `check` report has an ERROR or a `due` report has an OVERDUE asset, 2 for a usage or input error, else 0. The code counts even when the document does not select the `exitCode` field.

## Schema in short

| Operation | Original command | Result |
|---|---|---|
| `check(today, window = 30)` | `check` | counts and findings CAL001 to CAL042 |
| `due(today, window = 30)` | `due` | counts and OVERDUE, IN_GRACE, DUE_SOON assets |
| `schedule(today, month \| from + to)` | `schedule` | calibrations of non-retired assets that fall due in the range |
| `generateSample` (mutation) | `generate-sample` | writes the synthetic sample to the store, returns the planted finding IDs |
| `importCsv(register, history, registerFile, historyFile)` (mutation) | `--register`, `--history` | reads CSV text with the same column rules and writes it to the store |

The rules, due-date formula (`add_months` with a clamp to the last day of a shorter month), grace logic, rule IDs, messages, report order, and exit codes are the same as in the original. See `schema.graphql` for each field.

## Sample output

`node bin/run.js --today 2026-03-01 --query '{ check { errors warnings findings { row id severity assetId message } } }'` (first findings):

```
{
  "data": {
    "check": {
      "errors": 10,
      "warnings": 8,
      "findings": [
        {
          "row": 1,
          "id": "CAL012",
          "severity": "WARN",
          "assetId": "DEMO-CAL-001",
          "message": "DUE_SOON: due 2026-03-15 in 14 days"
        },
        {
          "row": 3,
          "id": "CAL010",
          "severity": "ERROR",
          "assetId": "DEMO-CAL-003",
          "message": "OVERDUE: due 2026-02-27, grace ended 2026-02-27"
        },
```

`npm run demo` (end):

```
Calibration due (window 30 days, today 2026-03-01)
  OVERDUE   DEMO-CAL-004  due 2025-12-01  -90 days  grace 0   QA Lab Lead
  OVERDUE   DEMO-CAL-005  due 2026-02-10  -19 days  grace 10  Maintenance Lead
  OVERDUE   DEMO-CAL-003  due 2026-02-27   -2 days  grace 0   Production Lead
  IN_GRACE  DEMO-CAL-009  due 2026-02-25   -4 days  grace 10  Production Lead
  IN_GRACE  DEMO-CAL-010  due 2026-02-28   -1 days  grace 7   QA Lab Lead
  DUE_SOON  DEMO-CAL-012  due 2026-03-01    0 days  grace 0   QA Lab Lead
  DUE_SOON  DEMO-CAL-001  due 2026-03-15   14 days  grace 0   QA Lab Lead
  DUE_SOON  DEMO-CAL-013  due 2026-03-30   29 days  grace 0   Production Lead
```

## Golden files

`golden/inputs/` holds the sample register and history of the original, plus an edge-case register and history (leap day, month end, missing fields, bad dates, date ties, orphan history rows). `golden/cases.json` lists 12 runs of the original with `--format json`. `golden/expected/` holds the output and exit code of each run, and `demo.txt` holds the original demo text. `tests/golden.test.js` imports the same CSV files through `importCsv`, runs the same report as a query, and compares the result field by field (snake_case keys become camelCase). The golden files were made with Python 3.14.

## Design notes

- `src/rules.js` is the rule engine. It takes rows of strings and `today`, and returns assets and findings. `src/reports.js` shapes them into the schema types. `src/api.js` builds the schema from `schema.graphql` with `buildSchema` and a root value, so the schema file is the single interface definition.
- Dates stay `YYYY-MM-DD` strings. Arithmetic uses whole UTC day numbers, so time zones and daylight saving time cannot shift a date. String compare gives date order.
- The store is one JSON file of raw CSV rows. The checks read the raw strings, so CAL001 and CAL002 behave as in the original. A write goes to a temporary file first and then a rename.
- Rule findings are report data, not GraphQL errors. The original reports a bad row and goes on; it never rejects a row. Only input problems (bad argument, bad month or range, negative window, unreadable store, missing CSV column) are GraphQL errors, with `extensions.code` = `INPUT_ERROR`. These are the cases where the original exits 2. They have no rule ID.

## Differences from the original

- No `--format text|md` output. Queries return JSON. Only the demo prints the original text form.
- The `--register` and `--history` file options are replaced by the store and the `importCsv` mutation, which takes CSV text. The file names shown in findings are arguments of `importCsv`.
- `generate-sample` builds the sample in code in the original. Here the same rows are a fixed seed file, `data/seed.json`.
- Usage error texts name GraphQL arguments (`month`, `from`, `to`) instead of CLI options (`--month`, `--from`, `--to`).
- Bad-date messages copy the texts of Python 3.14. Other Python versions can word them differently.
- `today` has no default inside the resolvers. The entry points supply the system date when `--today` is not given.

## Limits

- The tool reads and writes only its own store file. It sends no reminders and connects to no other system.
- It makes no claim of conformity to ISO 13485, ISO/IEC 17025, ISO 10012, or any other standard.
- It does not review certificate content, measurement uncertainty, or out-of-tolerance impact. For a failed calibration, it flags only a missing `impact_ref`.
- A duplicate `asset_id` row is flagged but left out of the `due` and `schedule` reports.
- Dates must fall between 1900 and 2100.
- The HTTP server has no authentication. It binds 127.0.0.1 only and is for local use.

All data in this repository is synthetic. Asset ids, certificates, and roles are fake.

## License

MIT. See [LICENSE](LICENSE).
