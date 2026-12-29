# Plan: UI redesign


## Context
Phase 1 and 2 are live in `main`. The page is a single 960px column: wide screens are half empty, the calculator pushes the fund list far down, and valuation is only a table of numbers. The user wants better use of space and visuals like the attached image (per-fund current vs 5-year average and range). User chose **sidebar + cards** and **range bar + 5-year line**.

## UX problems and fixes
| Problem | Fix |
|---|---|
| Narrow column, empty sides | Max width 1320px, two columns |
| Split scrolls out of view while ticking funds | Sticky calculator sidebar (about 340px) |
| No at-a-glance view of my funds | One valuation card per selected fund |
| Range and history hidden in a popup | Range bar and 5-year line on each card |
| Long list of 888 rows under everything | Tabs: **My funds** / **Explore all** |
| Numbers need interpreting | Plain-language verdict and a summary box |

## Layout
- **≥1024px:** header with update date and counts; left sidebar with settings, split and copy buttons; main area with tabs.
- **My funds tab:** cards in a `repeat(auto-fill, minmax(380px, 1fr))` grid, then "Summary and observations" (one generated line per fund).
- **Explore all tab:** existing search, pills and table, now wider. Opens by default when nothing is selected.
- **<1024px:** one column. A slim bar pinned at the bottom shows the total and liquid amount and jumps to the split.

## Card
```
Fund name                                   [Reasonably priced]
Category · benchmark NIFTY 500                     SIP: ₹2,000
Index P/E 22.1   5Y avg 23.5   -6.1%        Fund P/E today 17.9
19.4 |-------●----|--------------| 28.0      (range: ● today, | avg)
~~~~ 5-year line with dashed average ~~~~          (click: large chart)
```
- Index numbers and the fund's own P/E are labelled separately and never drawn on the same scale.
- After 36 months of own history, the card's range and line switch to the fund's data.
- Gold card: "P/E not applicable (commodity)". No benchmark: says so, shows fund P/E only.
- Verdicts by discount against average: more than 5% below "Reasonably priced"; within 5% "Fair value"; 5 to 20% above "Premium"; over 20% above "Elevated". Always text plus colour.
- The split rule is unchanged (below average qualifies), so a "Fair value" fund slightly below average still gets money.

## Sixth fund
The image names it: **Mirae Asset Gold ETF FoF**. Look up its AMFI Direct-Growth code and add it to `scripts/watchlist.json`. The image's P/E figures are illustrative and differ from the live data; the app shows live data. Its "Reg-G" plans share a portfolio with the Direct entries the app lists.

## Files
- `index.html`: sidebar, tabs, card grid, summary, mobile bar.
- `styles.css`: grid layout, card, range bar, verdict colours in light and dark.
- `app.js`: `renderCards()`, `renderSummary()`, tab state; reuse `loadJson` (with a per-benchmark cache), `openChart`, `fundRow`, `renderPlan`.
- `calc.js`: new verdicts in `statusOf`; pure `rangePosition()` and `sparklinePoints()` helpers. `signalOf`, `discountOf`, `allocate` unchanged.
- `tests/calc.test.js`: verdict bands and helpers.
- Sparklines and range bars are inline SVG/CSS; Chart.js stays for the large popup only.

## Steps
1. `git pull` first: the scheduled workflow may have committed new data.
2. Create `tasks/002-ui-redesign/` with `plan.md`, `context.md`, `task.md`.
3. Load the `dataviz` skill before writing chart code.
4. Helpers and tests, then layout, cards, summary, mobile bar.
5. Add the gold fund and refresh data.

No commit or push unless asked.

## Verification
- `node --test tests/calc.test.js` and `python -m unittest discover tests`.
- Headless browser against `python -m http.server`: screenshots at 1440, 1024 and 375px in light and dark; no sideways scroll; sidebar stays visible; card values match `data/index.json`; split unchanged from the current version; tabs, reload, shared link and popup work; no console errors.

## Plan checklist
- [x] Review current UI and data fields
- [x] Layout and chart style chosen by user
- [x] User approval of plan
