"""Offline fixtures. Run with python -B scripts/test_sync_official.py."""
import io
import json
import unittest
from unittest.mock import Mock, patch

import sync_official as s


def row(rank, name, article):
    return {"rank": rank, "name": name,
            "source": f"{s.HOST}/news/{article}/top-20-players-of-2026-{name.lower()}-{rank}"}


D = row(20, "dem0n", 46300)
X = row(19, "Example", 123456)


def feed(*rows):
    items = "".join(f'<item><title>Top 20 Players of 2026: {r["name"]} ({r["rank"]}) </title>'
                    f'<link>{r["source"]}</link></item>' for r in rows)
    return f"<rss><channel>{items}</channel></rss>".encode()


def calendar(*rows):
    entries = ["To be unveiled on January 9"] * 20
    for r in rows:
        entries[r["rank"] - 1] = (f'Dmytro <a href="{r["source"]}">&quot;'
                                  f'{r["name"]}&quot;</a> Myroshnychenko')
    return ('<p class="news-block"><strong>Top 20 players of 2026 calendar</strong></p><ol>'
            + ''.join(f'<li><p class="news-block">{x}</p></li>' for x in entries)
            + f'</ol><div class="comment"><a href="{X["source"]}">Example</a></div>').encode()


class Tests(unittest.TestCase):
    def test_calendar_no_comments_or_pending(self):
        self.assertEqual(s.calendar_results(calendar(D)), [D])
        self.assertEqual(s.calendar_results(calendar()), [])
        with self.assertRaises(ValueError):
            s.calendar_results(calendar(D).replace(b'2026', b'2025'))
        with self.assertRaises(ValueError):
            s.calendar_results(calendar(D).replace(b'<li>', b'', 1))

    def test_titles(self):
        self.assertEqual(s.rss_results(feed(D, X)), [D, X])
        self.assertEqual(s.rss_results(feed(D).replace(b'2026', b'2025')), [])
        self.assertEqual(s.rss_results(feed(D).replace(b'Top 20', b'Predict Top 20')), [])

    def test_rank_name_and_origin_must_match(self):
        for bad in (b'news/456/other', b'news/46300/top-20-players-of-2026-dem0n-19',
                    b'news/46300/top-20-players-of-2026-fake-20'):
            with self.assertRaises(ValueError):
                s.rss_results(feed(D).replace(D['source'].encode(), b'https://www.hltv.org/' + bad))
        with self.assertRaises(ValueError):
            s.rss_results(feed(D).replace(b'hltv.org/', b'hltv.org.example/'))
        for rank in (0, 21, 99):
            with self.assertRaises(ValueError):
                s.rss_results(feed(row(rank, 'abc', 1)))

    def test_merge(self):
        old = dict(D, team="FUT")
        self.assertEqual(s.merge([old], [X, D, X]), [old, X])
        for conflict in [row(19, "DEM0N", 1234), row(20, "other", 1234), row(19, "other", 46300)]:
            with self.assertRaises(ValueError):
                s.merge([D], [conflict])
        with self.assertRaises(ValueError):
            s.merge([D, D], [])

    @patch("builtins.print")
    @patch.object(s, "download")
    @patch.object(s.tempfile, "NamedTemporaryFile")
    def test_no_rewrite_or_network_after_completion(self, temp_file, download, _log):
        path = Mock()
        path.read_text.return_value = json.dumps({"year": 2026, "results": [D]})
        download.side_effect = [feed(D), calendar(D)]
        s.sync(path)
        path.read_text.return_value = json.dumps({"year": 2026, "results": [
            row(i, f"p{i}", i) for i in range(1, 21)]})
        s.sync(path)
        self.assertEqual(download.call_count, 2)
        temp_file.assert_not_called()

    @patch("builtins.print")
    @patch.object(s, "download")
    @patch.object(s.tempfile, "NamedTemporaryFile")
    def test_fallback_and_conflict(self, temp_file, download, _log):
        path = Mock()
        path.read_text.return_value = json.dumps({"year": 2026, "results": [D]})
        download.side_effect = [feed(row(19, "other", 777)), calendar(X, D)]
        with self.assertRaises(ValueError):
            s.sync(path)
        temp_file.assert_not_called()
        download.side_effect = [OSError("offline fixture"), calendar(X, D)]
        buf = io.StringIO()
        buf.name = "mock.json"
        temp_file.return_value.__enter__.return_value = buf
        with patch.object(s.Path, "replace") as move:
            s.sync(path)
            move.assert_called_once_with(path)
        self.assertEqual(json.loads(buf.getvalue())["results"], [D, X])


if __name__ == "__main__":
    unittest.main()
