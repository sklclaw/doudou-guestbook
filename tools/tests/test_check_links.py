"""Offline external-link tests; urlopen is always mocked."""

from contextlib import redirect_stderr, redirect_stdout
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import check_links as links


class Response:
    def __init__(self, code):
        self.code = code
        self.closed = False

    def getcode(self):
        return self.code

    def close(self):
        self.closed = True


class LinkTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.state = self.root / "state" / "links.json"
        self.write("index.html", '<a href="https://a.test/">a</a><a href="/local.html">local</a>')
        self.write("weekly-01.html", '<a href="https://b.test/">b</a>')
        self.write("daily/day.html", '<a href="https://c.test/">c</a>')
        self.write("other.html", '<a href="https://ignored.test/">ignored</a>')
        self.write("data.json", json.dumps({"weekly": [
            {"source": "https://source.test/", "url": "https://data.test/"},
            {"source": "weekly-01.html", "url": "/local"}]}))

    def write(self, relative, text):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def test_collects_only_required_sources_and_deduplicates(self):
        self.write("index.html", '<a href="https://a.test/">a</a><a href="https://a.test/">a</a>')
        self.assertEqual(links.collect_links(self.root), [
            "https://a.test/", "https://b.test/", "https://c.test/",
            "https://data.test/", "https://source.test/"])

    def test_first_run_init_summary_and_full_state(self):
        with patch.object(links, "check_url", side_effect=lambda url: "bad" if url == "https://a.test/" else "ok"):
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                code = links.main(["--root", str(self.root), "--state", str(self.state)])
        self.assertEqual(code, 1)
        self.assertEqual(stdout.getvalue(), "INIT 5 links, 1 bad\n")
        state = json.loads(self.state.read_text())
        self.assertEqual(len(state), 5)
        self.assertEqual(state["https://a.test/"]["status"], "bad")
        self.assertIn("ts", state["https://a.test/"])

    def test_only_ok_bad_and_bad_ok_transitions_are_printed(self):
        urls = links.collect_links(self.root)
        self.state.parent.mkdir(parents=True)
        old = {url: {"status": "ok", "ts": "old"} for url in urls}
        old["https://b.test/"] = {"status": "bad", "ts": "old"}
        old["https://c.test/"] = {"status": "bad", "ts": "old"}
        old["https://removed.test/"] = {"status": "bad", "ts": "old"}
        self.state.write_text(json.dumps(old))
        current = {url: "ok" for url in urls}
        current["https://a.test/"] = "bad"
        current["https://b.test/"] = "bad"
        with patch.object(links, "check_url", side_effect=lambda url: current[url]):
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                code = links.main(["--root", str(self.root), "--state", str(self.state)])
        self.assertEqual(code, 1)
        self.assertEqual(stdout.getvalue().splitlines(), [
            "NEW_BAD https://a.test/ (ok->bad)",
            "RECOVERED https://c.test/ (bad->ok)"])
        self.assertNotIn("removed.test", self.state.read_text())

    def test_unchanged_bad_has_empty_stdout_but_exit_one(self):
        urls = links.collect_links(self.root)
        self.state.parent.mkdir(parents=True)
        self.state.write_text(json.dumps({url: {"status": "bad", "ts": "old"} for url in urls}))
        with patch.object(links, "check_url", return_value="bad"):
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                code = links.main(["--root", str(self.root), "--state", str(self.state)])
        self.assertEqual(code, 1)
        self.assertEqual(stdout.getvalue(), "")

    def test_all_good_no_change_has_empty_stdout(self):
        urls = links.collect_links(self.root)
        self.state.parent.mkdir(parents=True)
        self.state.write_text(json.dumps({url: {"status": "ok", "ts": "old"} for url in urls}))
        with patch.object(links, "check_url", return_value="ok"):
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                code = links.main(["--root", str(self.root), "--state", str(self.state)])
        self.assertEqual((code, stdout.getvalue()), (0, ""))

    def test_head_405_403_501_fall_back_to_get(self):
        for status in (403, 405, 501):
            calls = []

            def fake(request, timeout):
                calls.append((request.get_method(), timeout))
                if request.get_method() == "HEAD":
                    raise HTTPError(request.full_url, status, "fallback", {}, None)
                return Response(200)

            with patch.object(links, "urlopen", side_effect=fake):
                self.assertEqual(links.check_url("https://fallback.test/"), "ok")
            self.assertEqual(calls, [("HEAD", 15), ("GET", 15)])

    def test_head_404_does_not_fallback_and_timeout_is_bad(self):
        with patch.object(links, "request_once", return_value=404) as request:
            self.assertEqual(links.check_url("https://missing.test/"), "bad")
            request.assert_called_once_with("https://missing.test/", "HEAD")
        with patch.object(links, "urlopen", side_effect=TimeoutError):
            self.assertEqual(links.check_url("https://slow.test/"), "bad")

    def test_response_is_closed_and_environment_proxy_not_reimplemented(self):
        response = Response(204)
        with patch.object(links, "urlopen", return_value=response) as opener:
            self.assertEqual(links.check_url("https://ok.test/"), "ok")
        self.assertTrue(response.closed)
        self.assertEqual(set(opener.call_args.kwargs), {"timeout"})
        request = opener.call_args.args[0]
        self.assertEqual(request.get_header("User-agent"), links.USER_AGENT)


if __name__ == "__main__":
    unittest.main()
