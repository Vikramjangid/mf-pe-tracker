# Tasks: UI redesign

Status: Done

## Implementation
- [x] git pull, tracking files
- [x] Load dataviz skill
- [x] calc.js: verdicts, rangePosition, sparklinePoints + tests
- [x] index.html and styles.css: sidebar, tabs, cards, mobile bar
- [x] app.js: cards, summary, tabs
- [x] Add Mirae Asset Gold ETF FoF and refresh data

## Verify
- [x] node --test and python unittest
- [x] Syntax checks
- [x] Browser: 1440/1024/375px, light and dark, no sideways scroll, sticky sidebar
- [x] Card values match data/index.json; split unchanged; tabs, reload, shared link, popup; no console errors

## Not verified
- Not tried on a real phone or in Firefox/Safari (headless Edge only).
- Own-history cards (36+ months) have no live data yet, so they were not seen in the browser.
