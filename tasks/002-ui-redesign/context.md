# Context: UI redesign

## Key decisions (and why)
- Sidebar + cards, range bar + 5-year line (user choice).
- 5Y average and range are the benchmark's until a fund has 36 months of own history; fund P/E is labelled separately, never on the same scale.
- Sparklines and range bars are inline SVG/CSS; Chart.js only in the popup.
- Sixth fund (from user's image): Mirae Asset Gold ETF FoF.

## Relevant files
index.html, styles.css, app.js, calc.js, tests/calc.test.js, scripts/watchlist.json

## Constraints and assumptions
No commit or push unless asked. Split rule unchanged.

## Gotchas
- AMFI writes domestic FoF two ways; the second spelling was being skipped (fixed, adds 10 schemes).
- Mobile bar must be a button, not an anchor: the URL hash stores the selection.

## Links
- Reference image: per-fund current vs 5Y average and range cards.

## Open questions
