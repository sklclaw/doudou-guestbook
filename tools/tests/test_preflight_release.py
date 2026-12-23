import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("preflight_release", TOOLS / "preflight_release.py")
preflight = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(preflight)


class PreflightReleaseTests(unittest.TestCase):
    def make_site(self, root: Path):
        base = "https://example.test/"
        page = lambda url: f'''<!doctype html><html><head>
<link rel="canonical" href="{url}">
<meta property="og:url" content="{url}">
<meta property="og:title" content="Test">
<meta property="og:description" content="Test">
<meta property="og:type" content="website">
<link rel="stylesheet" href="./theme.css">
</head><body><h1>Test</h1></body></html>'''
        (root / "index.html").write_text(page(base), encoding="utf-8")
        (root / "archive.html").write_text(page(base + "archive.html"), encoding="utf-8")
        (root / "theme.css").write_text("body{}", encoding="utf-8")
        (root / "data.json").write_text(json.dumps({
            "updated_at": "2026-01-01T00:00:00",
            "updated_at_human": "2026-01-01 00:00",
            "weekly": [], "daily": [], "trending": [], "macro": [],
        }), encoding="utf-8")
        (root / "archive.json").write_text("[]", encoding="utf-8")
        (root / "search-index.json").write_text("[]", encoding="utf-8")
        (root / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {base}sitemap.xml\n", encoding="utf-8")
        (root / "sitemap.xml").write_text(
            f'<urlset><url><loc>{base}</loc></url><url><loc>{base}archive.html</loc></url></urlset>',
            encoding="utf-8",
        )
        (root / "feed.json").write_text(json.dumps({
            "version": "https://jsonfeed.org/version/1.1",
            "title": "Test",
            "items": [{"id": "1", "url": base}],
        }), encoding="utf-8")
        (root / "feed.xml").write_text(
            '<rss><channel><title>Test</title><item><title>One</title></item></channel></rss>',
            encoding="utf-8",
        )

    def test_valid_site_passes(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self.make_site(root)
            report = preflight.preflight(root)
            self.assertEqual(report["status"], "pass", report)

    def test_missing_required_file_fails(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self.make_site(root)
            (root / "feed.xml").unlink()
            report = preflight.preflight(root)
            self.assertEqual(report["status"], "fail")
            self.assertIn("feed.xml", report["missing_required"])

    def test_private_artifact_name_fails(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self.make_site(root)
            (root / "assets-search-index.json").write_text("{}", encoding="utf-8")
            report = preflight.preflight(root)
            self.assertEqual(report["status"], "fail")
            self.assertIn("assets-search-index.json", report["private_artifacts"])


if __name__ == "__main__":
    unittest.main()
