#!/usr/bin/env python3
"""Block publication when generated public text leaks internal details.

Read-only scan of *.html, *.xml, *.json, *.css and *.js.  Directory exclusions
are .git, tools, tests, node_modules and state.  --keys replaces the built-in
patterns with one regex per line (# comments and blank lines are ignored).
--allow accepts path:line entries or regexes matched against each line/location;
its default is tools/secret-allow.txt when that file exists.  This scanner never
edits the files it examines.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import os
from pathlib import Path
import re
import sys

SUFFIXES = {".html", ".xml", ".json", ".css", ".js"}
SKIP_DIRS = {".git", "tools", "tests", "node_modules", "state"}
DEFAULT_ALLOW = Path("tools/secret-allow.txt")

# These patterns mirror leak-keys.sample.txt.  CONTEXT_HEX_KEY is handled by a
# linear two-pass check for the built-in set: find hex candidates first, then
# test task/job context once per line.  Custom --keys remain ordinary regexes.
CONTEXT_HEX_KEY = r"(?i)[0-9a-f]{12,24}\b"
LEGACY_CONTEXT_HEX_KEY = r"(?i)(?=[^\r\n]*\b(?:task|job)\b)[0-9a-f]{12,24}\b"
CONTEXT_HEX_KEYS = {CONTEXT_HEX_KEY, LEGACY_CONTEXT_HEX_KEY}
HEX_CANDIDATE = re.compile(CONTEXT_HEX_KEY)
TASK_JOB_CONTEXT = re.compile(r"\b(?:task|job)\b", re.IGNORECASE)
DEFAULT_KEYS = (
    r"\bcron\b",
    r"推送侧|采集链路|digest\s*槽位|巡检|看门狗|watchdog",
    r"(?<![\d.])192\.168\.\d{1,3}(?:\.\d{1,3}){1}(?![\d.])",
    r"/home/|~/",
    CONTEXT_HEX_KEY,
    r"(?i)\b(?:hermes|step-5|openclaw)\b",
    # Additional identifiers from the existing redact vocabulary.
    r"(?i)openclaw-kb|hermes[-_][a-z0-9_-]+|至尊联盟|本地资产门户",
    r"(?i)trycloudflare\.com|ngrok(?:-free)?\.app|ngrok\.io|loca\.lt|serveo\.net",
)
CRON_FALSE_POSITIVE = re.compile(r"\bcron\s+job\s+不存在\b", re.IGNORECASE)


@dataclass(frozen=True)
class Finding:
    path: str
    line: int
    snippet: str


def compile_keys(keys_file: Path | None = None) -> list[re.Pattern]:
    raw = list(DEFAULT_KEYS)
    if keys_file is not None:
        try:
            raw = [line.strip() for line in keys_file.read_text(encoding="utf-8-sig").splitlines()
                   if line.strip() and not line.lstrip().startswith("#")]
        except OSError as exc:
            raise ValueError(f"cannot read keys file: {exc}") from exc
    try:
        return [re.compile(pattern, re.IGNORECASE) for pattern in raw]
    except re.error as exc:
        raise ValueError(f"invalid key regex: {exc}") from exc


def allow_rules(path: Path | None) -> tuple[set[tuple[str, int]], list[re.Pattern]]:
    exact: set[tuple[str, int]] = set()
    patterns: list[re.Pattern] = []
    if path is None or not path.exists():
        return exact, patterns
    try:
        lines = path.read_text(encoding="utf-8-sig").splitlines()
    except OSError as exc:
        raise ValueError(f"cannot read allow file: {exc}") from exc
    for number, raw in enumerate(lines, 1):
        value = raw.strip()
        if not value or value.startswith("#"):
            continue
        match = re.fullmatch(r"(.+):(\d+)", value)
        if match:
            exact.add((match.group(1).removeprefix("./"), int(match.group(2))))
        else:
            try:
                patterns.append(re.compile(value, re.IGNORECASE))
            except re.error as exc:
                raise ValueError(f"invalid allow regex on line {number}: {exc}") from exc
    return exact, patterns


def public_files(root: Path) -> list[Path]:
    files = []
    for directory, dirs, names in os.walk(root, followlinks=False):
        dirs[:] = sorted(name for name in dirs if name not in SKIP_DIRS)
        for name in sorted(names):
            path = Path(directory) / name
            if path.suffix.lower() in SUFFIXES and path.is_file() and not path.is_symlink():
                files.append(path)
    return sorted(files, key=lambda path: path.relative_to(root).as_posix())


def line_has_leak(line: str, keys: list[re.Pattern], *, contextual_hex: bool) -> bool:
    """Linear built-in matching; contextual_hex applies only to default keys.

    The former lookahead rescanned the rest of a long line from every possible
    hex start (quadratic on minified JS/HTML).  Candidate and context searches
    are each linear, and context is tested at most once for the whole line.
    """
    hit = any(pattern.search(line) for pattern in keys)
    contextual_hit = contextual_hex and bool(HEX_CANDIDATE.findall(line)) and bool(
        TASK_JOB_CONTEXT.search(line))
    if CRON_FALSE_POSITIVE.search(line) and not contextual_hit and all(
            match.group(0).lower() == "cron" for pattern in keys
            for match in pattern.finditer(line)):
        # Suppress only the explicit "cron job 不存在" explanation.  A
        # contextual hex hit or any other match on that line still blocks.
        hit = False
    return hit or contextual_hit


def scan(root: Path, *, keys_file: Path | None = None, allow_file: Path | None = DEFAULT_ALLOW) -> tuple[list[Finding], int]:
    if not root.is_dir():
        raise ValueError(f"not a directory: {root}")
    keys = compile_keys(keys_file)
    # Also recognize the previous sample/lookahead spelling so existing custom
    # --keys files retain their contextual meaning without the quadratic scan.
    contextual_hex = any(pattern.pattern in CONTEXT_HEX_KEYS for pattern in keys)
    if contextual_hex:
        keys = [pattern for pattern in keys if pattern.pattern not in CONTEXT_HEX_KEYS]
    exact, patterns = allow_rules(allow_file)
    files = public_files(root)
    findings: list[Finding] = []
    for path in files:
        relative = path.relative_to(root).as_posix()
        try:
            lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
        except OSError as exc:
            # An unreadable publish candidate cannot safely pass a blocking gate.
            findings.append(Finding(relative, 0, f"UNREADABLE: {exc}"))
            continue
        for number, line in enumerate(lines, 1):
            location = f"{relative}:{number}"
            if (relative, number) in exact:
                continue
            if any(pattern.search(location) or pattern.search(line) for pattern in patterns):
                continue
            if line_has_leak(line, keys, contextual_hex=contextual_hex):
                snippet = re.sub(r"\s+", " ", line).strip()
                if len(snippet) > 160:
                    snippet = snippet[:157] + "..."
                findings.append(Finding(relative, number, snippet))
    return findings, len(files)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--keys", type=Path)
    parser.add_argument("--allow", type=Path, default=DEFAULT_ALLOW)
    args = parser.parse_args(argv)
    try:
        findings, count = scan(args.root, keys_file=args.keys, allow_file=args.allow)
    except ValueError as exc:
        print(f"ERROR {exc}", file=sys.stderr)
        return 2
    for item in findings:
        print(f"{item.path}:{item.line}: {item.snippet}")
    if findings:
        return 1
    print(f"PASS {count} files", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
