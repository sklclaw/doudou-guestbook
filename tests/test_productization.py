from __future__ import annotations

import json
import shutil
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from build_search_index import build_index
from gen_feed import build_feed
from sources import (
    embed_json_snapshot,
    normalize_https_url,
    normalize_sources,
    render_daily_item,
    render_sources,
    sources_missing_scan,
)


class SourceTests(unittest.TestCase):
    def test_legacy_item_renders_and_is_reported(self) -> None:
        item = {"num": 1, "title": "旧数据", "source": "示例通讯社", "summary": "摘要"}
        markup = render_daily_item(item)
        self.assertIn("旧数据", markup)
        self.assertIn("来源待补", markup)
        missing = sources_missing_scan({"daily": [item], "weekly": []})
        self.assertEqual(len(missing), 1)
        self.assertEqual(missing[0]["kind"], "daily")

    def test_legacy_url_is_a_clickable_source(self) -> None:
        item = {"title": "旧链接", "source": "示例", "source_url": "http://example.com/news"}
        sources = normalize_sources(item)
        self.assertEqual(sources[0]["url"], "https://example.com/news")
        markup = render_sources(item)
        self.assertIn('target="_blank"', markup)
        self.assertIn('rel="noopener noreferrer"', markup)
        self.assertEqual(sources_missing_scan({"daily": [item], "weekly": []}), [])

    def test_multiple_sources_are_one_per_line_and_safe(self) -> None:
        local_ip = ".".join(("127", "0", "0", "1"))
        private_ip = ".".join(("192", "168", "1", "8"))
        item = {"sources": [
            {"name": "甲", "url": "https://example.com/a", "published_at": "2026-12-17"},
            {"name": "乙", "url": "https://example.org/b"},
            {"name": "危险", "url": "http://" + local_ip + "/private"},
            {"name": "危险", "url": "https://localhost/private"},
            {"name": "危险", "url": "javascript:alert(1)"},
        ]}
        markup = render_sources(item)
        self.assertEqual(markup.count('<li class="source-item">'), 2)
        self.assertEqual(markup.count('target="_blank"'), 2)
        self.assertNotIn(local_ip, markup)
        self.assertNotIn("javascript:", markup)
        self.assertIn('<time class="source-date"', markup)

    def test_strict_https_rejects_http(self) -> None:
        private_ip = ".".join(("192", "168", "1", "8"))
        self.assertEqual(normalize_https_url("http://example.com/a"), "https://example.com/a")
        self.assertEqual(normalize_https_url("http://example.com/a", upgrade_http=False), "")
        self.assertEqual(normalize_https_url("https://user:pass@example.com/a"), "")
        self.assertEqual(normalize_https_url("https://" + private_ip + "/a"), "")

    def test_grouped_daily_scan(self) -> None:
        data = {"daily": [{"date": "2026-12-17", "items": [
            {"num": 1, "title": "缺来源"},
            {"num": 2, "title": "有来源", "sources": [{"name": "示例", "url": "https://example.com"}]},
        ]}], "weekly": []}
        missing = sources_missing_scan(data)
        self.assertEqual([row["title"] for row in missing], ["缺来源"])


class BuildTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.site = Path(self.temp.name)
        (self.site / "search").mkdir()
        (self.site / "archive").mkdir()
        shutil.copy2(ROOT / "search/index.html", self.site / "search/index.html")
        shutil.copy2(ROOT / "archive/index.html", self.site / "archive/index.html")
        weekly = []
        for index in range(12):
            date = f"2026-12-{12 - index:02d}"
            name = f"weekly-{date}.html"
            title = f"AI 与宏观周报 {index + 1}"
            summary = f"第 {index + 1} 期摘要，讨论美联储、AI 与市场。"
            (self.site / name).write_text(
                f'<!doctype html><html><head><title>{title}</title>'
                f'<meta name="description" content="{summary}"></head>'
                f'<body><article><h1>{title}</h1><p>{summary}</p></article></body></html>',
                encoding="utf-8",
            )
            weekly.append({
                "date": date,
                "title": title,
                "url": f"./{name}",
                "one_line": summary,
                "themes": ["AI", "宏观", "一句话总结"],
                "sources": [{"name": "示例", "url": "https://example.com/source"}],
            })
        self.data = {
            "updated_at": "2026-12-17T12:00:00+08:00",
            "daily": [{"date": "2026-12-17", "headline": "今日早报", "items": [
                {"num": 1, "title": "日报项", "summary": "日报摘要", "sources": [{"name": "示例", "url": "https://example.com/daily"}]},
            ]}],
            "weekly": weekly,
            "trending": [],
            "macro": {},
        }
        (self.site / "data.json").write_text(json.dumps(self.data, ensure_ascii=False), encoding="utf-8")

    def tearDown(self) -> None:
        self.temp.cleanup()

    def test_search_index_fields_and_snapshot(self) -> None:
        entries, missing = build_index(self.site)
        self.assertEqual(len(entries), 12)
        self.assertEqual(missing, [])
        self.assertEqual(set(entries[0]), {"url", "title", "summary", "tags", "date"})
        self.assertNotIn("一句话总结", entries[0]["tags"])
        self.assertTrue(embed_json_snapshot(self.site / "search/index.html", "search-index-data", entries))
        page = (self.site / "search/index.html").read_text(encoding="utf-8")
        self.assertIn('"url":"./weekly-2026-12-12.html"', page)

    def test_archive_snapshot_and_script_safety(self) -> None:
        self.data["weekly"][0]["title"] = "包含 </script> 的标题"
        embed_json_snapshot(self.site / "archive/index.html", "archive-data", self.data)
        page = (self.site / "archive/index.html").read_text(encoding="utf-8")
        self.assertNotIn("包含 </script>", page)
        self.assertIn("包含 \\u003c/script>", page)

    def test_feed_contains_ten_weekly_and_latest_daily(self) -> None:
        feed = build_feed(self.data)
        ns = {"a": "http://www.w3.org/2005/Atom"}
        entries = feed.findall("a:entry", ns)
        self.assertEqual(len(entries), 11)
        titles = [entry.findtext("a:title", namespaces=ns) for entry in entries]
        self.assertIn("今日早报", titles)
        xml = ET.tostring(feed, encoding="unicode")
        self.assertIn("https://semperaug.github.io/doudou-guestbook/weekly-2026-12-12.html", xml)
        self.assertIn('rel="noopener noreferrer"', xml)
        self.assertNotIn("http://example.com", xml)


if __name__ == "__main__":
    unittest.main()
