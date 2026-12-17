"""Regression tests for validate_site.py; uses only temporary synthetic sites."""

import json
from pathlib import Path
import sys
import tempfile
import unittest

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import validate_site as site


class SiteFixture:
    def __init__(self, root: Path) -> None:
        self.root = root

    def write(self, relative: str, text: str) -> Path:
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def page(self, relative: str, *, canonical: bool = True, preview: bool = False) -> Path:
        head = '<meta charset="utf-8">'
        public_path = "" if relative == "index.html" else relative
        if canonical:
            head += (f'<link rel="canonical" href="https://example.test/project/{public_path}">'
                     f'<meta property="og:url" content="https://example.test/project/{public_path}">'
                     '<meta property="og:title" content="Test"><meta property="og:description" content="Test">'
                     '<meta property="og:type" content="website">')
        if preview:
            head += '<meta name="robots" content="noindex,nofollow">'
        return self.write(relative, f"<!doctype html><html><head>{head}</head><body>"
                            '<h1 id="top">Test</h1><a href="#top">top</a></body></html>')

    def build(self) -> None:
        self.write("robots.txt", "User-agent: *\nSitemap: https://example.test/project/sitemap.xml\n")
        self.page("index.html")
        self.write("data.json", json.dumps({key: [] for key in site.DATA_KEYS}))
        self.write("sitemap.xml", '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                     '<url><loc>https://example.test/project/</loc></url></urlset>')


class ValidatorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.fixture = SiteFixture(Path(self.temp.name))

    def run_validator(self) -> list[site.Finding]:
        return site.Validator(self.fixture.root).run()

    def assertCheck(self, check: str) -> None:
        self.assertTrue(any(item.check == check for item in self.run_validator()),
                        f"expected {check} finding")

    def test_clean_fixture_passes_and_rss_json_feed_parse(self) -> None:
        self.fixture.build()
        self.fixture.write("feed.xml", '<rss version="2.0"><channel><title>News</title>'
                           '<item><title>One</title></item></channel></rss>')
        self.fixture.write("feed.json", json.dumps({"version": "https://jsonfeed.org/version/1.1",
                           "title": "News", "items": [{"id": "1", "content_text": "One"}]}))
        self.assertEqual(self.run_validator(), [])

    def test_missing_and_mismatched_metadata(self) -> None:
        self.fixture.build()
        self.fixture.page("about.html", canonical=False)
        self.assertCheck("canonical")
        self.assertCheck("og")

    def test_missing_link_and_anchor(self) -> None:
        self.fixture.build()
        self.fixture.write("index.html", '<a href="missing.html">bad</a><a href="#absent">bad</a>')
        self.assertCheck("link")
        self.assertCheck("anchor")

    def test_sitemap_requires_exact_formal_pages(self) -> None:
        self.fixture.build()
        self.fixture.page("about.html")
        self.assertCheck("sitemap")
        self.fixture.write("sitemap.xml", '<urlset><url><loc>https://example.test/project/</loc></url>'
                           '<url><loc>https://example.test/project/about.html</loc></url>'
                           '<url><loc>https://example.test/project/ghost.html</loc></url></urlset>')
        self.assertTrue(any("not a formal page" in item.message for item in self.run_validator()))

    def test_data_whitelist_and_recursive_internal_fields(self) -> None:
        self.fixture.build()
        data: dict[str, object] = {key: [] for key in site.DATA_KEYS}
        data.update(cron={}, weekly=[{"nested": {"file_size": 1}}])
        self.fixture.write("data.json", json.dumps(data))
        self.assertCheck("data")
        data = {key: [] for key in site.DATA_KEYS}
        self.fixture.write("data.json", json.dumps(data))
        self.assertEqual(self.run_validator(), [])

    def test_unrendered_weekly_table(self) -> None:
        self.fixture.build()
        self.fixture.page("weekly-2026-01-01.html")
        page = self.fixture.root / "weekly-2026-01-01.html"
        page.write_text(page.read_text().replace("</body>", "<p>| a | b |</p></body>"))
        self.assertCheck("weekly-table")

    def test_preview_noindex(self) -> None:
        self.fixture.build()
        self.fixture.page("preview-v2/index.html", canonical=False)
        self.assertCheck("noindex")

    def test_public_private_data_and_http_links(self) -> None:
        self.fixture.build()
        self.fixture.write("index.html", '<a href="http://example.com/story">external</a>'
                           '<p>/home/alice/private 192.168.1.2 https://x.trycloudflare.com</p>')
        findings = self.run_validator()
        self.assertCheck("http-link")
        self.assertTrue(any("local filesystem path" in item.message for item in findings))
        self.assertTrue(any("private address/tunnel" in item.message for item in findings))

    def test_private_ipv6_and_malformed_feeds(self) -> None:
        self.fixture.build()
        self.fixture.write("index.html", "<p>::1 fd00::1 fe80::1</p>")
        self.fixture.write("rss.xml", "<rss><channel></channel></rss>")
        self.fixture.write("feed.json", '{"version":"bad","items":[]}')
        self.assertCheck("public-text")
        self.assertTrue(sum(item.check == "feed" for item in self.run_validator()) == 2)

    def test_same_origin_absolute_links_and_encoded_fragments(self) -> None:
        self.fixture.build()
        page = self.fixture.root / "index.html"
        page.write_text(page.read_text().replace("</body>", '<a href="https://example.test/project/#top">ok</a>'
                           '<a href="/project/#top">ok</a><a href="#top">ok</a></body>'))
        self.assertEqual(self.run_validator(), [])

    def test_cli_exit_codes(self) -> None:
        self.fixture.build()
        self.assertEqual(site.main(["--root", str(self.fixture.root)]), 0)
        self.fixture.page("broken.html", canonical=False)
        sitemap = self.fixture.root / "sitemap.xml"
        sitemap.write_text(sitemap.read_text().replace("</urlset>",
            "<url><loc>https://example.test/project/broken.html</loc></url></urlset>"))
        self.assertEqual(site.main(["--root", str(self.fixture.root), "--json"]), 1)


if __name__ == "__main__":
    unittest.main()
