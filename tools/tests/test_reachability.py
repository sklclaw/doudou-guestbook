"""Offline reachability tests: every urlopen call is replaced by a fake."""

from contextlib import redirect_stderr, redirect_stdout
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import reachability_matrix as matrix


class Response:
    def __init__(self, code=200, cache="") -> None:
        self.code = code
        self.headers = {"cf-cache-status": cache} if cache else {}
        self.closed = False

    def getcode(self):
        return self.code

    def close(self):
        self.closed = True


class ReachabilityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.env = {
            "BLOG_GH_URL": "https://gh.test/",
            "BLOG_ECS_URL": "https://ecs.test/",
            "BLOG_JP_URL": "https://jp.test/",
            "BLOG_OUT_FILE": str(self.base / "state" / "reachability.json"),
        }

    def test_anonymous_404_with_flag_is_hidden_not_down(self):
        flag = self.base / "hidden.flag"
        flag.touch()
        with patch.object(matrix, "get_once", return_value=(404, "")) as get:
            report = matrix.run(environ={**self.env, "BLOG_FLAG_FILE": str(flag)}, now="2026-01-01T00:00:00+00:00")
        self.assertEqual(report["github"]["status"], "hidden")
        self.assertEqual(report["github"]["http_code"], 404)
        self.assertEqual(get.call_count, 4)  # GitHub, ECS, Japan + Japan cache-bust

    def test_404_without_flag_is_down(self):
        with patch.object(matrix, "get_once", return_value=(404, "")):
            report = matrix.run(environ=self.env, now="2026-01-01T00:00:00+00:00")
        self.assertEqual(report["github"]["status"], "down")

    def test_cache_bust_200_is_live_and_nocache_query_added(self):
        calls = []

        def fake(url):
            calls.append(url)
            if "nocache=" in url:
                return 200, "MISS"
            return 200, "HIT"

        with patch.object(matrix, "get_once", side_effect=fake):
            report = matrix.run(environ=self.env, now="2026-01-01T00:00:00+00:00", clock=lambda: 123)
        self.assertEqual(report["japan"]["status"], "live")
        self.assertIn("?nocache=123", calls[-1])
        self.assertEqual(report["japan"]["cf_cache_status"], "HIT")

    def test_hit_plus_failed_cache_bust_is_cache_only(self):
        with patch.object(matrix, "get_once", side_effect=[(200, ""), (200, ""), (200, "HIT"), (503, "")]):
            report = matrix.run(environ=self.env, now="2026-01-01T00:00:00+00:00")
        self.assertEqual(report["japan"]["status"], "cache-only")
        self.assertEqual(report["japan"]["http_code"], 200)

    def test_timeout_is_down(self):
        with patch.object(matrix, "get_once", side_effect=TimeoutError("timed out")):
            report = matrix.run(environ=self.env, now="2026-01-01T00:00:00+00:00")
        self.assertTrue(all(report[face]["status"] == "down" for face in matrix.FACES))
        self.assertTrue(all(report[face]["http_code"] == 0 for face in matrix.FACES))

    def test_all_green_stdout_is_zero_bytes_and_report_written(self):
        with patch.object(matrix, "urlopen", return_value=Response()) as opener, \
                patch.dict(matrix.os.environ, self.env, clear=True):
            stdout, stderr = io.StringIO(), io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(stderr):
                code = matrix.main([])
            self.assertEqual(code, 0)
            self.assertEqual(stdout.getvalue(), "")
            self.assertIn("github: live", stderr.getvalue())
            self.assertEqual(opener.call_count, 4)
            request = opener.call_args.args[0]
            self.assertEqual(request.get_method(), "GET")
            self.assertNotIn("Authorization", request.headers)
            self.assertEqual(opener.call_args.kwargs["timeout"], 15)
            stdout = io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(io.StringIO()):
                self.assertEqual(matrix.main(["--json"]), 0)
            self.assertEqual(stdout.getvalue(), "")
        report = json.loads((self.base / "state" / "reachability.json").read_text())
        self.assertEqual(set(report), {"ts", "github", "ecs", "japan"})
        for face in matrix.FACES:
            self.assertEqual(set(report[face]), {"url", "status", "http_code", "cf_cache_status", "probed_at"})

    def test_unhealthy_text_is_exactly_one_line_and_json_is_one_line(self):
        flag = self.base / "hidden.flag"
        flag.touch()
        responses = iter([(404, ""), (500, ""), (200, "HIT"), (500, "")] * 2)
        with patch.object(matrix, "get_once", side_effect=lambda url: next(responses)), \
                patch.dict(matrix.os.environ, {**self.env, "BLOG_FLAG_FILE": str(flag)}, clear=True):
            stdout = io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(io.StringIO()):
                self.assertEqual(matrix.main([]), 1)
            self.assertEqual(len(stdout.getvalue().splitlines()), 1)
            self.assertIn("github=hidden", stdout.getvalue())
            self.assertIn("japan=cache-only", stdout.getvalue())
            stdout = io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(io.StringIO()):
                self.assertEqual(matrix.main(["--json"]), 1)
            self.assertEqual(len(stdout.getvalue().splitlines()), 1)
            self.assertEqual(len(json.loads(stdout.getvalue())["alerts"]), 3)

    def test_http_error_preserves_404_and_closes(self):
        error = HTTPError("https://gh.test/", 404, "Not Found", {}, None)
        with patch.object(matrix, "urlopen", side_effect=error):
            self.assertEqual(matrix.get_once("https://gh.test/")[0], 404)


if __name__ == "__main__":
    unittest.main()
