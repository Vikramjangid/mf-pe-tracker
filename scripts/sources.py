"""Clients and parsers for niftyindices, Tickertape and AMFI (stdlib only)."""
import json
import re
import time
import urllib.request
from datetime import date, datetime

USER_AGENT = "Mozilla/5.0 (compatible; mf-pe-tracker)"
NIFTY_URL = "https://niftyindices.com/BackPage/getpepbHistoricaldataDBtoString"
AMFI_URL = "https://portal.amfiindia.com/spages/NAVAll.txt"
TICKERTAPE_URL = "https://www.tickertape.in/mutualfunds/"
TICKERTAPE_SITEMAP = "https://www.tickertape.in/sitemaps/mutualfunds/sitemap.xml"


def http(url, data=None, headers=None, attempts=3, timeout=60):
    request = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT, **(headers or {})})
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read().decode("utf-8", errors="replace")
        except Exception as error:
            # A 4xx answer will not change on retry.
            if attempt == attempts or 400 <= getattr(error, "code", 0) < 500:
                raise
            time.sleep(2 * attempt)


def positive(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return round(number, 2) if 0 < number < 10000 else None


# --- niftyindices ---------------------------------------------------------

def parse_index_pe(text):
    """Return [(date, pe)] sorted oldest first."""
    rows = []
    for row in json.loads(text):
        pe = positive(row.get("pe"))
        if pe:
            rows.append((datetime.strptime(row["DATE"], "%d %b %Y").date(), pe))
    return sorted(rows)


def fetch_index_pe(name, start: date, end: date):
    cinfo = {"name": name, "startDate": start.strftime("%d-%b-%Y"),
             "endDate": end.strftime("%d-%b-%Y"), "indexName": name}
    body = json.dumps({"cinfo": str(cinfo)}).encode()
    text = http(NIFTY_URL, data=body, headers={
        "Content-Type": "application/json; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": "https://niftyindices.com",
    })
    rows = parse_index_pe(text)
    if not rows:
        raise ValueError("no P/E rows for " + name)
    return rows


# --- Tickertape -----------------------------------------------------------

def parse_tickertape(html):
    """Return {"isin": str, "pe": float | None} from a fund page."""
    match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not match:
        raise ValueError("page has no __NEXT_DATA__")
    props = json.loads(match.group(1))["props"]["pageProps"]
    return {"isin": props["securitySummary"]["meta"]["isin"],
            "pe": positive(props["mfPageFaq"]["ratios"].get("pe"))}


def fetch_tickertape(slug):
    return parse_tickertape(http(TICKERTAPE_URL + slug))


# Tickertape shortens these in its URLs.
ABBREVIATIONS = ((r"prudential", "pru"), (r"sun[\s-]*life", "sl"), (r"financial[\s-]+services", "finserv"),
                 (r"robeco", "rob"), (r"whiteoak[\s-]+capital", "woc"),
                 (r"fund[\s-]+of[\s-]+funds?", "fof"))


def name_key(text):
    """Comparable form of a scheme name or URL slug."""
    text = re.sub(r"\(.*?\)", " ", text.lower()).replace("&", " ")
    for pattern, short in ABBREVIATIONS:
        text = re.sub(pattern, short, text)
    words = re.findall(r"[a-z0-9]+", text)
    return "".join(w for w in words if w not in ("and", "plan", "scheme"))


def parse_sitemap(xml):
    """Return {name_key: [slug, ...]}."""
    slugs = {}
    for slug, name in re.findall(r"<loc>https://www\.tickertape\.in/mutualfunds/(([^<]*)-M_[A-Z0-9]+)</loc>", xml):
        slugs.setdefault(name_key(name), []).append(slug)
    return slugs


def fetch_sitemap():
    return parse_sitemap(http(TICKERTAPE_SITEMAP))


# --- AMFI -----------------------------------------------------------------

def parse_amfi(text):
    """Yield one dict per scheme row, tagged with its category header."""
    header = ""
    for line in text.splitlines():
        line = line.strip()
        if "Schemes(" in line or line.startswith("Close Ended") or line.startswith("Interval Fund"):
            header = line
            continue
        parts = line.split(";")
        if len(parts) < 8 or not parts[0].isdigit():
            continue
        try:
            nav_date = datetime.strptime(parts[7], "%d-%b-%Y").date()
        except ValueError:
            continue
        yield {"code": int(parts[0]), "isin": parts[1].strip(), "name": " ".join(parts[3].split()),
               "plan": parts[4], "option": parts[5], "date": nav_date, "header": header}


def fetch_amfi():
    return http(AMFI_URL, timeout=120)
