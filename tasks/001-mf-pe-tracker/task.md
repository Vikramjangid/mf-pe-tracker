# Tasks: MF P/E Tracker

Status: Done

## Setup
- [x] Task templates and tracking files

## Phase 1
- [x] scripts/sources.py (niftyindices, Tickertape, AMFI)
- [x] scripts/benchmarks.json and scripts/watchlist.json (verify ISINs and slugs)
- [x] scripts/fetch_pe.py with fallback caching
- [x] tests/test_fetch.py
- [x] Backfill benchmarks and fetch watchlist fund P/E (live run)
- [x] calc.js and tests/calc.test.js
- [x] index.html, app.js, styles.css (table, calculator, storage, copy, chart, labels, footer)
- [x] .github/workflows/update_pe.yml

## Phase 2
- [x] Universe from AMFI with Direct/Regular grouping and benchmark mapping
- [x] Search, category pills, lazy history loading, URL hash sharing
- [x] Tickertape ISIN matching and rolling batches; report coverage
- [x] README.md

## Verify
- [x] python -m unittest discover tests
- [x] node --test tests/
- [x] Live fetch run; spot-check index values and the five funds' P/E
- [x] Browser: split vs hand calculation, reload persistence, search, pills, chart, hash link, mobile width
- [x] Workflow YAML syntax check
- [x] Syntax check (lint) of Python and JS

## Not verified
- Workflow has not run on GitHub (needs a push); blocking of GitHub runners by niftyindices/Tickertape is unknown.
- "Copy plan" / "Copy link" buttons (clipboard) and the stale-data banner were not exercised in the browser.
- Lint = syntax checks only (node --check, Python parse, YAML parse); no linter installed.
- Fund P/E looked up for 63 schemes so far; the rest fill in at 40 per run.
