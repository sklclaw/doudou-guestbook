"""Offline title/h1 jargon inventory tests."""

from contextlib import redirect_stderr, redirect_stdout
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import title_jargon_scan as title_scan


class TitleTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def write(self, relative, text):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def scan(self, **kwargs):
        return title_scan.scan(self.root, **kwargs)

    def test_title_and_first_h1_are_both_scanned(self):
        self.write("weekly-01.html", "<title>cron 周报</title><h1>巡检 &amp; 复盘</h1><h1>digest</h1>")
        findings = self.scan()
        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0]["file"], "weekly-01.html")
        self.assertEqual(findings[0]["title"], "cron 周报")
        self.assertEqual(set(findings[0]["hits"]), {"cron", "巡检"})
        self.assertNotIn("digest", findings[0]["hits"])

    def test_h1_hit_when_title_is_clean(self):
        self.write("daily/day.html", "<title>普通标题</title><h1>采集链路<strong>复盘</strong></h1>")
        findings = self.scan()
        self.assertEqual(findings, [{"file": "daily/day.html", "title": "普通标题",
                                     "hits": ["采集链路", "链路"]}])

    def test_html_entities_and_double_encoded_quote_are_normalized(self):
        self.write("weekly-02.html", '<title>digest &amp;quot;槽位&amp;quot; &amp;amp; 复盘</title>')
        self.assertEqual(self.scan()[0]["title"], 'digest "槽位" & 复盘')
        self.assertEqual(self.scan()[0]["hits"], ["digest", "槽位"])

    def test_custom_terms_replace_defaults(self):
        self.write("weekly-03.html", "<title>cron 自定义词</title>")
        terms = self.write("terms.txt", "# comment\n自定义词\n")
        findings = self.scan(terms_file=terms)
        self.assertEqual(findings[0]["hits"], ["自定义词"])

    def test_clean_stdout_empty_and_hit_json_shape(self):
        self.write("weekly-04.html", "<title>普通周报</title><h1>平安的一周</h1>")
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            self.assertEqual(title_scan.main(["--root", str(self.root)]), 0)
        self.assertEqual(stdout.getvalue(), "")
        self.assertEqual(stderr.getvalue(), "")
        self.write("weekly-04.html", "<title>重构完成</title>")
        stdout = io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(io.StringIO()):
            self.assertEqual(title_scan.main(["--root", str(self.root), "--json"]), 1)
        result = json.loads(stdout.getvalue())
        self.assertEqual(result, [{"file": "weekly-04.html", "title": "重构完成", "hits": ["重构完成"]}])

    def test_only_weekly_and_daily_pages_are_scanned(self):
        self.write("index.html", "<title>cron</title>")
        self.write("other.html", "<title>digest</title>")
        self.assertEqual(self.scan(), [])


if __name__ == "__main__":
    unittest.main()
