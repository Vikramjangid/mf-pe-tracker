# Plan: MF P/E Tracker (Phase 1 + 2)


## Context
The repo holds only `README.md`, `.gitignore` and `CLAUDE.md`. Build a static, no-backend web app that shows mutual fund valuations and splits a monthly SIP toward undervalued funds, with data refreshed by GitHub Actions. Scope is Phase 1 (curated watchlist) and Phase 2 (all equity schemes), built and verified locally. **No commit or push.**

## What the data sources really give
| Source | Gives | Use |
|---|---|---|
| niftyindices.com (unofficial endpoint) | Daily index P/E, 5 years, tested from this machine | Buy signal and charts |
| Tickertape fund page (`__NEXT_DATA__`, `ratios.pe`) | Current fund P/E, no date, no history | Displayed fund P/E |
| AMFI `NAVAll.txt` | Scheme names, codes, ISINs, categories | Fund universe |
| mfapi.in, DalalOS free | No scheme P/E | Not used |
| Value Research | HTTP 403 bot challenge | Not used; the block will not be bypassed. RapidAPI wrapper listing was unreadable |
| Morningstar | No P/E in plain HTML; terms forbid copying | Not used now; possible later Playwright fallback |

**Accepted by user:** Tickertape's terms forbid copying or publishing its data, so publishing risks takedown or blocking.

## Decisions
- **Signal (user choice):** discount = benchmark P/E today vs its own 5-year average. A fund's own history replaces the benchmark once it has 36 monthly points. The fund's real P/E is shown beside it, labelled with its source.
- **Consequence:** funds sharing a benchmark get the same discount weight.
- **Benchmarks:** Large Cap → Nifty 100; Flexi/Multi/ELSS/Focused/Value → Nifty 500; Large & Mid → LargeMidcap 250; Mid → Midcap 150; Small → Smlcap 250; index funds → the tracked index; sectoral → name keyword table (SBI PSU → Nifty PSE). Unmapped funds are listed with no signal.
- **Gold funds:** fixed % (default 10), no P/E.
- **Watchlist:** about 25 popular schemes (Direct Growth), including the five named: 360 ONE ELSS Tax Saver Nifty 50 Index, Parag Parikh Flexi Cap, Edelweiss Small Cap, Motilal Oswal Large & Midcap, SBI PSU. The sixth was never named.
- **Calculator (as specified):** eligible if current < average; weight = discount fraction; fixed gold first; cap per fund (default 40% of equity pool); round down to ₹500; all remainder → "Liquid Fund / Dry Powder", with no redistribution.
- Python stdlib only; plain JavaScript; Chart.js from CDN.

## Files
```
.github/workflows/update_pe.yml   cron '0 13 * * 1-5' + manual trigger, commits data/
scripts/watchlist.json            curated schemes: code, ISIN, Tickertape slug, benchmark
scripts/benchmarks.json           index names and category/keyword mapping
scripts/sources.py                niftyindices, Tickertape, AMFI clients (retry, delay)
scripts/fetch_pe.py               builds data/; keeps previous value when a source fails
data/index.json                   all schemes: id, name, category, benchmark, P/E, average
data/benchmarks/<slug>.json       5-year index history (lazy-loaded)
data/funds/<code>.json            fund's own monthly P/E history (lazy-loaded)
calc.js                           pure calculator, testable in Node
app.js, index.html, styles.css    table, search, category pills, chart modal, storage
tests/test_fetch.py, tests/calc.test.js
README.md                         setup, data sources, limits, disclaimer
tasks/001-mf-pe-tracker/          plan.md, context.md, task.md (CLAUDE.md workflow)
tasks/_templates/                 missing today; create the three templates
```
`data/index.json` replaces the single `pe_data.json`, so Phase 1 and 2 share one format.

## Approach
1. Create task templates and tracking files.
2. **Phase 1:** data clients and `fetch_pe.py` with tests; backfill benchmarks; `calc.js` with tests; UI with `localStorage`, "Copy Plan", chart with 5-year average line, stale-data and source labels, not-investment-advice footer.
3. **Phase 2:** universe from AMFI, Direct/Regular grouped as one portfolio; search and category pills; lazy history files; URL hash sharing (`#amt=…&funds=…`); fund P/E for non-watchlist schemes in rolling daily batches with a 2 s delay, matched to Tickertape by ISIN.

## Risks
- niftyindices or Tickertape may block GitHub's servers. This can only be checked after a push.
- Tickertape may change its page. Failures keep the last value, mark it stale and fail loudly in the log.
- Fund P/E quality: for Motilal Oswal L&M, sources range from 41.8 to 52.4. It is display-only until 36 months of history.
- Matching every scheme to a Tickertape page may be incomplete; coverage will be reported.

## Verification
- `python -m unittest discover tests` and `node --test tests/`.
- Run `python scripts/fetch_pe.py` against live sources; spot-check index values and the five funds' P/E.
- Serve with `python -m http.server`; in a browser check the split against a hand calculation, persistence after reload, search, pills, chart, hash link and mobile width.
- Workflow file: syntax check only until pushed.

## Plan checklist
- [x] Explore repository
- [x] Research data sources (niftyindices, Tickertape, AMFI, mfapi, Value Research, Morningstar, DalalOS, factsheets)
- [x] Decide buy signal and data sources with user
- [x] User approval of plan
