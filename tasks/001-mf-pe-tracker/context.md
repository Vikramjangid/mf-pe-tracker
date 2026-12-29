# Context: MF P/E Tracker

## Key decisions (and why)
- Signal = benchmark P/E vs its own 5Y average (no source has past fund P/E; mixing fund and index P/E misleads). Fund's own history takes over at 36 monthly points.
- Fund P/E scraped from Tickertape. User accepted that its terms forbid copying/publishing.
- Value Research answers 403 bot challenge: not used, not bypassed. Morningstar: not used.
- One data format (data/index.json) for both phases.

## Constraints and assumptions
- No commit or push. Python stdlib only, plain JS, Chart.js from CDN.
- Sixth fund of the user was never named.

## Gotchas
- niftyindices endpoint: POST /BackPage/getpepbHistoricaldataDBtoString, body {"cinfo": "{'name':..,'startDate':'01-Jan-2022',..}"}. Unofficial.
- Index names: "NIFTY SMLCAP 250", "NIFTY LARGEMID250" (long forms return []).
- SBI PSU Direct ISIN INF200K01UY4 (Tickertape slug M_SBUP, not M_SBIPF).
- AMFI list: https://portal.amfiindia.com/spages/NAVAll.txt, columns code;isin;isin2;name;plan;option;nav;date.

## Links
- https://www.tickertape.in/mutualfunds/<slug>  (__NEXT_DATA__ props.pageProps.mfPageFaq.ratios.pe)

## Open questions
- Do niftyindices / Tickertape block GitHub runners? Only testable after push.

## Added during implementation
- Tickertape shortens names in URLs (pru, sl, finserv, rob, woc, fof): see ABBREVIATIONS in scripts/sources.py. ISIN check guards against wrong matches.
- data/tickertape.json caches slug and last-checked date (not in the original file list).
- Gold funds are never looked up (no P/E).
- TradingView "Historisches KGV" Pine script (user asked): not usable; needs per-ticker EPS, runs only inside TradingView.
- Browser check done with headless Edge over CDP against python -m http.server.
