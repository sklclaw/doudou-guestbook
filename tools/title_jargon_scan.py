#!/usr/bin/env python3
"""Inventory internal jargon in weekly/daily titles and first h1 text.

This is a read-only report: rewriting belongs in source-side SEO overrides.
--terms optionally replaces the built-in one-term-per-line vocabulary (# comments
and blank lines ignored).  A hit exits 1; a clean scan exits 0 with empty stdout.
--json emits [{file, title, hits: [...]}] only when there are hits.
"""

from __future__ import annotations

import argparse
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys

DEFAULT_TERMS = ("cron", "推送侧", "采集链路", "digest", "槽位", "巡检", "链路", "兜底", "重构完成")


def normalized_text(value: str) -> str:
    # HTMLParser already resolves one layer.  Repeated unescape also handles
    # double-encoded entities such as &amp;quot; in generated markup.
    for _ in range(3):
        decoded = unescape(value)
        if decoded == value:
            break
        value = decoded
    return re.sub(r"\s+", " ", value).strip()


class TitleParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.h1 = ""
        self._capture: str | None = None
        self._parts: list[str] = []
        self._title_done = False
        self._h1_done = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if self._capture is None:
            if tag == "title" and not self._title_done:
                self._capture = "title"
                self._parts = []
            elif tag == "h1" and not self._h1_done:
                self._capture = "h1"
                self._parts = []

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if self._capture == tag or (self._capture == "title" and tag == "head"):
            text = normalized_text("".join(self._parts))
            if self._capture == "title":
                self.title = text
                self._title_done = True
            else:
                self.h1 = text
                self._h1_done = True
            self._capture = None
            self._parts = []

    def handle_data(self, data: str) -> None:
        if self._capture is not None:
            self._parts.append(data)


def load_terms(path: Path | None) -> list[str]:
    if path is None:
        return list(DEFAULT_TERMS)
    try:
        lines = path.read_text(encoding="utf-8-sig").splitlines()
    except OSError as exc:
        raise ValueError(f"cannot read terms file: {exc}") from exc
    return [line.strip() for line in lines if line.strip() and not line.lstrip().startswith("#")]


def scan(root: Path, terms_file: Path | None = None) -> list[dict]:
    if not root.is_dir():
        raise ValueError(f"not a directory: {root}")
    terms = load_terms(terms_file)
    patterns = [(term, re.compile(re.escape(term), re.IGNORECASE)) for term in terms]
    pages = sorted(root.glob("weekly-*.html")) + sorted((root / "daily").glob("*.html"))
    findings: list[dict] = []
    for path in pages:
        try:
            text = path.read_text(encoding="utf-8-sig", errors="replace")
        except OSError as exc:
            raise ValueError(f"cannot read {path.name}: {exc}") from exc
        parser = TitleParser()
        parser.feed(text)
        parser.close()
        title = parser.title or parser.h1
        candidates = [value for value in (parser.title, parser.h1) if value]
        if not candidates:
            continue
        hits = []
        for term, pattern in patterns:
            if any(pattern.search(value) for value in candidates):
                hits.append(term)
        if hits:
            findings.append({"file": path.relative_to(root).as_posix(),
                             "title": title, "hits": hits})
    return findings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--terms", type=Path)
    args = parser.parse_args(argv)
    try:
        findings = scan(args.root, args.terms)
    except ValueError as exc:
        print(f"ERROR {exc}", file=sys.stderr)
        return 2
    if findings:
        if args.json:
            print(json.dumps(findings, ensure_ascii=False, indent=2))
        else:
            for item in findings:
                print(f"{item['file']}: {', '.join(item['hits'])} | {item['title']}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
