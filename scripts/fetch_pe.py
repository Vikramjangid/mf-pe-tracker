"""Build data/ from AMFI (fund list), niftyindices (index P/E) and Tickertape (fund P/E).

A source that fails never erases data: the previous value and its date are kept,
and the run exits with status 1 after writing.
"""
import argparse
import json
import re
import sys
import time
from datetime import date, timedelta
from pathlib import Path

import sources

ROOT = Path(__file__).resolve().parent.parent
HISTORY_YEARS = 5
OWN_HISTORY_MONTHS = 60
MAX_CONSECUTIVE_FAILURES = 5

DEBT_WORDS = re.compile(r"gilt|\bsdl\b|\bibx\b|g-?sec|bond|debt|money market|liquid|overnight|crisil", re.I)


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    temp.replace(path)


# --- fund universe --------------------------------------------------------

def category_of(header, name):
    """App category for a scheme, or None if it is out of scope."""
    if not header.startswith("Open Ended"):
        return None
    inner = header.partition("(")[2].rstrip(")").lower()
    # AMFI writes the category both as "FoF Domestic" and "Fund of Funds Scheme (Domestic)".
    domestic_fof = "fof domestic" in inner or "fund of funds scheme (domestic" in inner
    if "gold" in inner or (domestic_fof and "gold" in name.lower()):
        return None if "silver" in name.lower() else "Gold"
    if "index funds" in inner:
        if "debt" in inner or "hybrid" in inner or DEBT_WORDS.search(name):
            return None
        return "Index"
    if not inner.startswith("equity scheme") or "etf" in inner:
        return None
    for needle, category in (
            ("large & mid", "Large & Mid Cap"), ("large cap", "Large Cap"), ("flexi", "Flexi Cap"),
            ("multi cap", "Multi Cap"), ("mid cap", "Mid Cap"), ("small cap", "Small Cap"),
            ("elss", "ELSS"), ("focused", "Focused"), ("value", "Value/Contra"), ("contra", "Value/Contra"),
            ("dividend", "Dividend Yield"), ("sectoral", "Sectoral/Thematic"), ("thematic", "Sectoral/Thematic")):
        if needle in inner:
            return category
    return None


def benchmark_of(category, name, config):
    if category == "Index":
        match = re.search(r"(nifty.*?)(?:\bindex\b|\bfund\b|\betf\b|$)", name, re.I)
        return config["index_aliases"].get(sources.name_key(match.group(1))) if match else None
    if category == "Sectoral/Thematic":
        # Drop the fund house so "Bank of India ..." is not read as a banking fund.
        text = re.sub(r"^(bank of india|union|canara robeco)\b", "", name.lower())
        return next((slug for pattern, slug in config["sector_keywords"] if re.search(pattern, text)), None)
    return config["categories"].get(category)


def build_universe(rows, config, today):
    """One entry per portfolio: Direct and Regular plans share a name."""
    groups = {}
    for row in rows:
        option = (row["option"] or row["name"]).lower()
        if "growth" not in option or "idcw" in option or (today - row["date"]).days > 30:
            continue
        category = category_of(row["header"], row["name"])
        if category:
            groups.setdefault(sources.name_key(row["name"]), (category, []))[1].append(row)
    funds = []
    for category, plans in groups.values():
        plans.sort(key=lambda r: (not (r["plan"] or r["name"]).lower().count("direct"), r["code"]))
        main = plans[0]
        funds.append({"id": main["code"], "name": main["name"], "cat": category,
                      "bench": None if category == "Gold" else benchmark_of(category, main["name"], config),
                      "isins": [p["isin"] for p in plans if p["isin"].startswith("INF")],
                      "codes": [p["code"] for p in plans]})
    return sorted(funds, key=lambda f: f["name"].lower())


# --- histories ------------------------------------------------------------

def summarise_index(name, rows):
    """rows: [(date, pe)] oldest first. Averages use daily values, the chart month ends."""
    values = [pe for _, pe in rows]
    monthly = {day.strftime("%Y-%m"): pe for day, pe in rows}
    return ({"name": name, "pe": rows[-1][1], "avg": round(sum(values) / len(values), 2),
             "min": min(values), "max": max(values), "date": rows[-1][0].isoformat(),
             "from": rows[0][0].isoformat()},
            [{"month": month, "pe": pe} for month, pe in monthly.items()])


def add_month(history, month, pe):
    """Keep one point per month; a later reading in the month replaces the earlier one."""
    merged = {point["month"]: point["pe"] for point in history}
    merged[month] = pe
    return [{"month": m, "pe": merged[m]} for m in sorted(merged)]


def apply_fund_pe(fund, history, pe, today):
    history = add_month(history, today.strftime("%Y-%m"), pe)
    recent = [point["pe"] for point in history[-OWN_HISTORY_MONTHS:]]
    fund.update(pe=pe, peDate=today.isoformat(), months=len(recent),
                ownAvg=round(sum(recent) / len(recent), 2))
    return history


def pick_targets(funds, state, watch, today, batch):
    """Watchlist every run, then the longest-unchecked others not yet checked this month."""
    watched = [f for f in funds if f["id"] in watch and f["cat"] != "Gold"]
    month = today.strftime("%Y-%m")
    due = [f for f in funds
           if f["id"] not in watch and f["cat"] != "Gold"
           and not state.get(str(f["id"]), {}).get("checked", "").startswith(month)]
    due.sort(key=lambda f: state.get(str(f["id"]), {}).get("checked", ""))
    return watched + due[:batch]


def lookup_fund_pe(fund, entry, sitemap, delay):
    """Return the fund P/E from the first Tickertape page whose ISIN matches, else None."""
    cached = entry.get("slug")
    for slug in ([cached] if cached else sitemap.get(sources.name_key(fund["name"]), [])):
        time.sleep(delay)
        page = sources.fetch_tickertape(slug)
        if page["isin"] in fund["isins"]:
            entry["slug"] = slug
            return page["pe"]
    entry.pop("slug", None)
    return None


# --- run ------------------------------------------------------------------

def run(data_dir, today, batch, delay):
    config = read_json(ROOT / "scripts" / "benchmarks.json", None)
    watch = {f["id"] for f in read_json(ROOT / "scripts" / "watchlist.json", None)["funds"]}
    previous = read_json(data_dir / "index.json", {"funds": [], "benchmarks": {}})
    old_funds = {f["id"]: f for f in previous["funds"]}
    errors = []

    try:
        funds = build_universe(sources.parse_amfi(sources.fetch_amfi()), config, today)
        if len(funds) < 200:
            raise ValueError(f"only {len(funds)} schemes parsed")
    except Exception as error:
        errors.append(f"AMFI: {error}")
        funds = previous["funds"]
    if not funds:
        sys.exit("No fund list and no previous data: " + "; ".join(errors))

    for fund in funds:
        old = old_funds.get(fund["id"], {})
        fund.update({k: old[k] for k in ("pe", "peDate", "months", "ownAvg") if k in old})
        fund["watch"] = fund["id"] in watch
    for missing in sorted(watch - {f["id"] for f in funds}):
        errors.append(f"watchlist scheme {missing} is not in the fund list")

    benchmarks = dict(previous["benchmarks"])
    start = today - timedelta(days=365 * HISTORY_YEARS + 1)
    for slug in sorted({f["bench"] for f in funds if f["bench"]}):
        name = config["indices"][slug]
        try:
            benchmarks[slug], history = summarise_index(name, sources.fetch_index_pe(name, start, today))
            write_json(data_dir / "benchmarks" / f"{slug}.json", history)
        except Exception as error:
            errors.append(f"index {name}: {error}")
        time.sleep(delay)

    state = read_json(data_dir / "tickertape.json", {})
    try:
        sitemap = sources.fetch_sitemap()
    except Exception as error:
        errors.append(f"Tickertape sitemap: {error}")
        sitemap = {}
    failures = 0
    targets = pick_targets(funds, state, watch, today, batch)
    found = 0
    for fund in targets:
        entry = state.get(str(fund["id"]), {})
        if not sitemap and not entry.get("slug"):
            continue
        try:
            pe = lookup_fund_pe(fund, entry, sitemap, delay)
            failures = 0
        except Exception as error:
            errors.append(f"Tickertape {fund['name']}: {error}")
            failures += 1
            if failures >= MAX_CONSECUTIVE_FAILURES:
                errors.append("Tickertape: too many failures in a row, stopping")
                break
            continue
        entry["checked"] = today.isoformat()
        state[str(fund["id"])] = entry
        if pe:
            found += 1
            path = data_dir / "funds" / f"{fund['id']}.json"
            write_json(path, apply_fund_pe(fund, read_json(path, []), pe, today))
        elif fund["watch"] and fund["cat"] != "Gold":
            errors.append(f"Tickertape: no P/E found for watchlist fund {fund['name']}")

    write_json(data_dir / "tickertape.json", state)
    write_json(data_dir / "index.json",
               {"updated": today.isoformat(), "benchmarks": benchmarks, "funds": funds})

    print(f"{len(funds)} schemes, {len(benchmarks)} indices, fund P/E {found}/{len(targets)} this run, "
          f"{sum(1 for f in funds if 'pe' in f)} schemes with fund P/E in total")
    for error in errors:
        print("ERROR", error, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--batch", type=int, default=40, help="non-watchlist funds to look up")
    parser.add_argument("--delay", type=float, default=2.0, help="seconds between requests")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    args = parser.parse_args()
    sys.exit(run(args.data_dir, date.today(), args.batch, args.delay))
