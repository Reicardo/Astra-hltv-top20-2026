"""Append only published HLTV 2026 results to official.json. Python 3.11+, no dependencies."""
import json
import re
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

HOST = "https://www.hltv.org"
RSS = HOST + "/rss/news"
CALENDAR = HOST + "/news/46291/top-20-players-of-2026-introduction"
TITLE = re.compile(r"Top\s+20\s+players\s+of\s+2026\s*:\s*(\S+)\s*\((\d{1,2})\)", re.I)
ARTICLE = re.compile(r"https://www\.hltv\.org/news/([1-9][0-9]*)/top-20-players-of-2026-([a-z0-9-]+)-([1-9]|1[0-9]|20)")


def norm(name):
    return re.sub("[^a-z0-9]", "", name.casefold())


def record(rank, name, url):
    if type(rank) is not int or not 1 <= rank <= 20:
        raise ValueError("Invalid rank")
    if not isinstance(name, str) or not re.fullmatch(r"[\w.-]{1,32}", name) or not norm(name):
        raise ValueError("Invalid player ID")
    match = ARTICLE.fullmatch(url) if isinstance(url, str) else None
    if not match or int(match[3]) != rank or norm(match[2]) != norm(name):
        raise ValueError(f"Article URL does not match #{rank} {name}")
    return {"rank": rank, "name": name, "source": url}


def rss_results(payload):
    tree = ET.fromstring(payload)
    items = tree.findall("./channel/item")
    if not items:
        raise ValueError("Missing HLTV news feed")
    rows = []
    for item in items:
        title = item.findtext("title", "").replace("\u2060", "").strip()
        m = TITLE.fullmatch(title)
        if m:
            rows.append(record(int(m[2]), m[1], item.findtext("link", "").strip()))
    return rows


class Calendar(HTMLParser):
    """Read the first official countdown list only. Ignore sidebars and comments."""
    def __init__(self):
        super().__init__()
        self.state = "before"
        self.rank = 0
        self.rows = []
        self.url = None

    def handle_data(self, data):
        if self.state == "before" and " ".join(data.lower().split()) == "top 20 players of 2026 calendar":
            self.state = "heading"
        elif self.url:
            self.label += data

    def handle_starttag(self, tag, attrs):
        if self.state == "heading" and tag == "ol":
            self.state = "list"
        elif self.state == "list" and tag == "li":
            self.rank += 1
        elif self.state == "list" and tag == "a":
            href = dict(attrs).get("href") or ""
            if "/top-20-players-of-2026-" in href:
                self.url = HOST + href if href.startswith("/news/") else href
                self.label = ""

    def handle_endtag(self, tag):
        if self.state == "list" and tag == "ol":
            self.state = "done"
        elif self.state == "list" and tag == "a" and self.url:
            name = self.label.replace("\u2060", "").strip().strip('"“”')
            self.rows.append(record(self.rank, name, self.url))
            self.url = None


def calendar_results(payload):
    parser = Calendar()
    parser.feed(payload.decode("utf-8"))
    parser.close()
    if parser.state != "done" or parser.rank != 20:
        raise ValueError("Missing or incomplete 2026 calendar")
    return parser.rows


def download(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Astra-HLTV-Top20-2026/1.0"})
    with urllib.request.urlopen(request, timeout=25) as response:
        if response.geturl() != url:
            raise ValueError("Unexpected redirect")
        payload = response.read(4_000_001)
    if len(payload) > 4_000_000:
        raise ValueError("Response too large")
    return payload


def merge(current, incoming):
    rows = {}
    names = set()
    ids = set()
    for group in (current, incoming):
        for r in group:
            rank = r["rank"]
            row = record(rank, r["name"], r["source"])
            key = norm(row["name"])
            news_id = ARTICLE.fullmatch(row["source"])[1]
            if rank in rows:
                existing = rows[rank]
                if group is current or norm(existing["name"]) != key or existing["source"] != row["source"]:
                    raise ValueError(f"Conflicting results at #{rank}")
                continue
            if key in names or news_id in ids:
                raise ValueError("Duplicate player or article")
            names.add(key)
            ids.add(news_id)
            rows[rank] = r
    return [rows[k] for k in sorted(rows, reverse=True)]


def sync(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if data["year"] != 2026 or not isinstance(data["results"], list):
        raise ValueError("Wrong results file")
    current = merge(data["results"], [])
    if len(current) == 20:
        print("Final standings already complete.")
        return
    sources = []
    for url, parse in ((RSS, rss_results), (CALENDAR, calendar_results)):
        try:
            sources.append(parse(download(url)))
        except (OSError, ValueError, ET.ParseError) as exc:
            print(f"Could not verify {url}: {exc}", file=sys.stderr)
    if not any(sources):
        raise RuntimeError("Neither official source returned a verified ranking")
    combined = merge(current, [r for source in sources for r in source])
    if len(combined) == len(current):
        print(f"No new ranks. {len(current)}/20 confirmed.")
        return
    data["results"] = combined
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as out:
        json.dump(data, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write("\n")
    Path(out.name).replace(path)
    print(f"Published ranks confirmed: {len(combined)}/20.")


if __name__ == "__main__":
    sync(Path("official.json"))
