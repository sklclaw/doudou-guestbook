"""Offline public-secret scanner tests using synthetic temporary sites."""

from contextlib import redirect_stderr, redirect_stdout
import io
from pathlib import Path
import sys
import tempfile
import time
import unittest

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import secret_scan_public as scanner


class SecretScanTests(unittest.TestCase):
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
        return scanner.scan(self.root, **kwargs)

    def test_true_positives_cron_lan_and_home(self):
        self.write("index.html", "<p>cron</p>\n<p>192.168.10.1</p>\n<p>/home/alice/private</p>")
        findings, count = self.scan()
        self.assertEqual(count, 1)
        self.assertEqual([(item.path, item.line) for item in findings],
                         [("index.html", 1), ("index.html", 2), ("index.html", 3)])

    def test_absent_cron_job_explanation_does_not_match(self):
        self.write("index.html", "<p>cron job 不存在</p>")
        findings, count = self.scan()
        self.assertEqual(findings, [])
        self.assertEqual(count, 1)

    def test_root_relative_href_is_not_home_path(self):
        self.write("index.html", '<a href="/weekly-x.html">weekly</a>')
        self.assertEqual(self.scan()[0], [])

    def test_allow_exact_line_and_regex(self):
        self.write("index.html", "cron\n192.168.1.1\nwatchdog\n")
        allow = self.write("allow.txt", "index.html:1\n^192\\.168\\.\n")
        findings, _ = self.scan(allow_file=allow)
        self.assertEqual([(item.line, item.snippet) for item in findings], [(3, "watchdog")])

    def test_skipped_directories_and_suffixes(self):
        for directory in (".git", "tools", "tests", "node_modules", "state"):
            self.write(f"{directory}/leak.html", "cron")
        self.write("notes.md", "cron")
        self.write("assets/app.js", "clean();")
        findings, count = self.scan()
        self.assertEqual(findings, [])
        self.assertEqual(count, 1)

    def test_hex_identifier_requires_task_or_job_context(self):
        self.write("data.json", '{"a":"deadbeef1234","b":"task deadbeef1234","c":"JOB ABCDEF123456"}')
        findings, _ = self.scan()
        self.assertEqual([item.line for item in findings], [1])
        self.assertIn("task deadbeef1234", findings[0].snippet)

    def assert_long_line_matches_short_line(self, suffix, expected_hit):
        # The filler is hex alphabet without whitespace: it makes the old
        # lookahead rescan to EOL from every start, reproducing minified assets.
        filler = "a" * (150 * 1024)
        short = "prefix " + suffix
        long = filler + " " + suffix
        self.write("short.js", short)
        self.write("long.js", long)
        started = time.monotonic()
        findings, count = self.scan()
        elapsed = time.monotonic() - started
        self.assertEqual(count, 2)
        self.assertLess(elapsed, 2.0, f"150KB single-line scan took {elapsed:.3f}s")
        short_hits = [item.path for item in findings if item.path == "short.js"]
        long_hits = [item.path for item in findings if item.path == "long.js"]
        self.assertEqual(short_hits, ["short.js"] if expected_hit else [])
        self.assertEqual(long_hits, ["long.js"] if expected_hit else [])
        for item in findings:
            self.assertEqual(item.line, 1)
            self.assertLessEqual(len(item.snippet), 160)

    def test_150kb_single_line_with_task_matches_short_version_quickly(self):
        self.assert_long_line_matches_short_line("task deadbeef1234", True)

    def test_150kb_single_line_without_context_matches_short_version_quickly(self):
        self.assert_long_line_matches_short_line("deadbeef1234", False)

    def test_custom_keys_replace_defaults(self):
        self.write("index.html", "cron INTERNAL_ONLY")
        keys = self.write("keys.txt", "# comment\nINTERNAL_ONLY\n")
        findings, _ = self.scan(keys_file=keys)
        self.assertEqual(len(findings), 1)
        self.assertIn("INTERNAL_ONLY", findings[0].snippet)

    def test_custom_legacy_hex_key_keeps_context_semantics(self):
        self.write("data.json", '{"a":"deadbeef1234","b":"task deadbeef1234"}')
        keys = self.write("keys.txt", scanner.LEGACY_CONTEXT_HEX_KEY + "\n")
        findings, _ = self.scan(keys_file=keys)
        self.assertEqual(len(findings), 1)
        self.assertIn("task deadbeef1234", findings[0].snippet)

    def test_cli_pass_stdout_empty_and_fail_exit_one(self):
        self.write("index.html", "clean")
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            code = scanner.main(["--root", str(self.root), "--allow", str(self.root / "missing.allow")])
        self.assertEqual(code, 0)
        self.assertEqual(stdout.getvalue(), "")
        self.assertEqual(stderr.getvalue(), "PASS 1 files\n")
        self.write("index.html", "cron")
        stdout = io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(io.StringIO()):
            self.assertEqual(scanner.main(["--root", str(self.root)]), 1)
        self.assertEqual(stdout.getvalue(), "index.html:1: cron\n")

    def test_sample_key_file_is_valid_and_matches_defaults(self):
        sample = TOOLS / "leak-keys.sample.txt"
        self.assertEqual(len(scanner.compile_keys(sample)), len(scanner.compile_keys()))
        with self.assertRaises(ValueError):
            scanner.compile_keys(self.write("bad.keys", "[unterminated\n"))


if __name__ == "__main__":
    unittest.main()
