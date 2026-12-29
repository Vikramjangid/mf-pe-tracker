# mf-pe-tracker

A static page that compares Indian mutual fund valuations and splits a monthly SIP toward the cheaper ones.
No server, database or login. Settings stay in your browser.

**For education and comparison only. Not investment advice.**

## Run locally

```sh
python -m http.server 8000      # then open http://localhost:8000
python scripts/fetch_pe.py      # refresh data/ (Python 3.10+, no packages)
python -m unittest discover tests
node --test tests/calc.test.js
```

## Publish

1. Push to GitHub.
2. Settings → Pages → deploy from branch `main`, folder `/`.
3. Settings → Actions → General → Workflow permissions → read and write.
4. Actions → "Update P/E data" → Run workflow, and check that it passes.

## How the split works

- A fund qualifies when its signal P/E is below its 5-year average.
- The signal is the benchmark index's P/E against its own average. After 36 monthly readings, the fund's own history is used instead.
- Verdicts compare the signal P/E with its average: more than 5% below is "Reasonably priced", within 5% "Fair value", up to 20% above "Premium", beyond that "Elevated".
- Gold funds get a fixed share. The rest is divided by discount size, capped per fund and rounded down.
- Everything left over is shown as "Liquid Fund / Dry Powder". It is not redistributed.

## Data sources and limits

| Data | Source | Refresh |
|---|---|---|
| Scheme list | AMFI `NAVAll.txt` | every run |
| Index P/E, 5 years | niftyindices.com (unofficial endpoint) | every run |
| Fund P/E, current only | Tickertape fund pages | `scripts/watchlist.json` every run; others 40 per run |

- **Tickertape's terms forbid copying or publishing its data.** Publishing this site or repository risks a takedown request or being blocked. Ask them for permission, or remove that step, if this matters to you.
- niftyindices or Tickertape may refuse requests from GitHub's servers. A failed source keeps its previous value and date, the page marks old data, and the workflow run fails.
- Funds whose index has no NSE P/E (BSE and most factor indices, many themes) have no signal.
- `python scripts/fetch_pe.py --batch 1000` looks up every fund P/E at once (over 800 requests, about an hour). Prefer the daily batches.

## Editing the watchlist

Add `{"id": <AMFI Direct-Growth scheme code>, "name": "..."}` to `scripts/watchlist.json`.
