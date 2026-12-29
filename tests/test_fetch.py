import contextlib
import io
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fetch_pe  # noqa: E402
import sources  # noqa: E402

CONFIG = fetch_pe.read_json(fetch_pe.ROOT / "scripts" / "benchmarks.json", None)
TODAY = date(2026, 12, 30)


def amfi(*rows, header="Open Ended Schemes(Equity Scheme - Flexi Cap Fund)"):
    lines = [header] + [f"{c};INF{c};-;{name};{plan};Growth;10.0;29-Dec-2026" for c, name, plan in rows]
    return "\n".join(lines)


class Parsers(unittest.TestCase):
    def test_index_rows_sorted_and_bad_values_dropped(self):
        text = json.dumps([{"DATE": "29 Dec 2026", "pe": "20.59"}, {"DATE": "28 Dec 2026", "pe": "-"},
                           {"DATE": "24 Dec 2026", "pe": "20.5"}])
        self.assertEqual(sources.parse_index_pe(text),
                         [(date(2026, 12, 24), 20.5), (date(2026, 12, 29), 20.59)])

    def test_tickertape_page(self):
        data = {"props": {"pageProps": {"securitySummary": {"meta": {"isin": "INF1"}},
                                        "mfPageFaq": {"ratios": {"pe": 17.9004}}}}}
        html = f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(data)}</script>'
        self.assertEqual(sources.parse_tickertape(html), {"isin": "INF1", "pe": 17.9})
        with self.assertRaises(ValueError):
            sources.parse_tickertape("<html></html>")

    def test_name_key_matches_tickertape_slugs(self):
        for name, slug in (
                ("Motilal Oswal Large and Midcap Fund", "motilal-oswal-large--midcap-fund"),
                ("ICICI Prudential Large Cap Fund (erstwhile Bluechip Fund)", "icici-pru-large-cap-fund"),
                ("Aditya Birla Sun Life Flexi Cap Fund", "aditya-birla-sl-flexi-cap-fund"),
                ("HDFC Gold ETF Fund of Fund", "hdfc-gold-etf-fof")):
            self.assertEqual(sources.name_key(name), sources.name_key(slug), name)


class Universe(unittest.TestCase):
    def test_direct_and_regular_group_under_direct(self):
        text = amfi((1, "Acme Flexi Cap Fund", "Regular Plan"), (2, "Acme Flexi Cap Fund", "Direct Plan"))
        [fund] = fetch_pe.build_universe(sources.parse_amfi(text), CONFIG, TODAY)
        self.assertEqual((fund["id"], fund["cat"], fund["bench"], fund["codes"]),
                         (2, "Flexi Cap", "nifty-500", [2, 1]))

    def test_categories_and_benchmarks(self):
        def bench(category, name):
            return fetch_pe.benchmark_of(category, name, CONFIG)

        self.assertEqual(bench("Index", "360 ONE ELSS Tax Saver Nifty 50 Index Fund"), "nifty-50")
        self.assertEqual(bench("Index", "Acme Nifty Midcap 150 Index Fund"), "nifty-midcap-150")
        self.assertIsNone(bench("Index", "Acme Nifty50 Equal Weight Index Fund"))
        self.assertIsNone(bench("Index", "Acme BSE Sensex Index Fund"))
        self.assertEqual(bench("Sectoral/Thematic", "SBI PSU FUND"), "nifty-pse")
        self.assertIsNone(bench("Sectoral/Thematic", "Bank of India Business Cycle Fund"))
        self.assertIsNone(fetch_pe.category_of(
            "Open Ended Schemes(Index Funds - Debt Funds)", "Acme Gilt Index Fund"))
        self.assertEqual(fetch_pe.category_of(
            "Open Ended Schemes(Other Scheme - FoF Domestic)", "Acme Gold Fund"), "Gold")
        self.assertEqual(fetch_pe.category_of(
            "Open Ended Schemes(Fund of Funds Scheme (Domestic) - Fund of Funds Scheme (Domestic))",
            "Acme Gold ETF Fund of Fund"), "Gold")


class History(unittest.TestCase):
    def test_one_point_per_month(self):
        history = fetch_pe.add_month([{"month": "2026-11", "pe": 19.0}], "2026-12", 18.0)
        self.assertEqual(fetch_pe.add_month(history, "2026-12", 17.0),
                         [{"month": "2026-11", "pe": 19.0}, {"month": "2026-12", "pe": 17.0}])

    def test_batch_takes_watchlist_then_oldest_unchecked(self):
        funds = [{"id": i, "cat": "Flexi Cap"} for i in (1, 2, 3, 4)] + [{"id": 5, "cat": "Gold"}]
        state = {"2": {"checked": "2026-12-01"}, "3": {"checked": "2026-11-15"}}
        picked = fetch_pe.pick_targets(funds, state, {1, 5}, TODAY, 2)
        self.assertEqual([f["id"] for f in picked], [1, 4, 3])


class FailingSources(unittest.TestCase):
    def test_previous_values_survive_and_exit_status_is_1(self):
        previous = {"updated": "2026-12-29",
                    "benchmarks": {"nifty-500": {"name": "NIFTY 500", "pe": 22.1, "avg": 23.5}},
                    "funds": [{"id": 122639, "name": "Parag Parikh Flexi Cap Fund", "cat": "Flexi Cap",
                               "bench": "nifty-500", "isins": ["INF879O01027"], "pe": 17.9,
                               "peDate": "2026-12-29", "months": 1, "ownAvg": 17.9, "watch": True}]}
        down = mock.Mock(side_effect=OSError("down"))
        with tempfile.TemporaryDirectory() as folder, mock.patch.multiple(
                sources, fetch_amfi=down, fetch_index_pe=down, fetch_sitemap=down, fetch_tickertape=down):
            data = Path(folder)
            fetch_pe.write_json(data / "index.json", previous)
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(fetch_pe.run(data, TODAY, batch=0, delay=0), 1)
            after = fetch_pe.read_json(data / "index.json", None)
        self.assertEqual(after["benchmarks"], previous["benchmarks"])
        self.assertEqual((after["funds"][0]["pe"], after["funds"][0]["peDate"]), (17.9, "2026-12-29"))


if __name__ == "__main__":
    unittest.main()
