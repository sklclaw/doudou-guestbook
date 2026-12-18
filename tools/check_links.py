#!/usr/bin/env python3
"""Incrementally check external HTTP(S) links without modifying the site.

Collect source/url strings from data.json and hrefs from weekly-*.html,
daily/*.html and index.html.  Each URL is checked with HEAD (15 second timeout),
falling back to a read-only GET for HTTP 405/403/501.  urllib's normal environment
proxy handling is left intact.  The state file is always fully refreshed; stdout
contains only ok->bad and bad->ok transitions, or one INIT summary on first run.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

TIMEOUT = 15
USER_AGENT = "DoudouBlogLinkHealthCheck/1.0 (+public link validation)"
FALLBACK_CODES = {403, 405, 501}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class LinkParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "a":
            return
        for key, value in attrs:
            if key.lower() == "href" and value:
                add_http_url(self.links, value)


def add_http_url(urls: set[str], value: str) -> None:
    value = value.strip()
    try:
        parts = urlsplit(value)
    except ValueError:
        return
    if parts.scheme.lower() in {"http", "https"} and parts.netloc:
        urls.add(value)


def json_urls(value: object) -> set[str]:
    urls: set[str] = set()
    if isinstance(value, dict):
        for key, child in value.items():
            if key.lower() in {"source", "url"} and isinstance(child, str):
                add_http_url(urls, child)
            else:
                urls.update(json_urls(child))
    elif isinstance(value, list):
        for child in value:
            urls.update(json_urls(child))
    return urls


def collect_links(root: Path) -> list[str]:
    urls: set[str] = set()
    data_path = root / "data.json"
    if data_path.is_file():
        try:
            urls.update(json_urls(json.loads(data_path.read_text(encoding="utf-8-sig"))))
        except (OSError, ValueError) as exc:
            raise ValueError(f"cannot parse data.json: {exc}") from exc
    pages = [root / "index.html"]
    pages.extend(sorted(root.glob("weekly-*.html")))
    pages.extend(sorted((root / "daily").glob("*.html")))
    for path in pages:
        if not path.is_file():
            continue
        try:
            parser = LinkParser()
            parser.feed(path.read_text(encoding="utf-8-sig", errors="replace"))
            parser.close()
        except OSError as exc:
            raise ValueError(f"cannot read {path.name}: {exc}") from exc
        urls.update(parser.links)
    return sorted(urls)


def response_code(response: object) -> int:
    getter = getattr(response, "getcode", None)
    code = getter() if callable(getter) else getattr(response, "status", None)
    return int(code or 0)


def request_once(url: str, method: str) -> int:
    request = Request(url, method=method, headers={"User-Agent": USER_AGENT})
    response = urlopen(request, timeout=TIMEOUT)
    try:
        return response_code(response)
    finally:
        response.close()


def check_url(url: str) -> str:
    try:
        try:
            code = request_once(url, "HEAD")
        except HTTPError as exc:
            code = int(exc.code)
            exc.close()
            if code in FALLBACK_CODES:
                try:
                    code = request_once(url, "GET")
                except HTTPError as fallback:
                    code = int(fallback.code)
                    fallback.close()
        return "ok" if 200 <= code < 400 else "bad"
    except (URLError, OSError, ValueError, TimeoutError):
        return "bad"


def load_state(path: Path) -> dict | None:
    if not path.exists():
        return None
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ValueError(f"cannot read link state: {exc}") from exc
    if not isinstance(value, dict):
        raise ValueError("link state must be a JSON object")
    return value


def write_state(path: Path, state: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8")


def run(root: Path, state_path: Path, concurrency: int = 8) -> tuple[dict, list[tuple[str, str, str]], bool]:
    previous = load_state(state_path)
    urls = collect_links(root)
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        statuses = list(pool.map(check_url, urls))
    timestamp = utc_now()
    state = {url: {"status": status, "ts": timestamp}
             for url, status in zip(urls, statuses)}
    changes: list[tuple[str, str, str]] = []
    if previous is not None:
        for url in urls:
            old = previous.get(url)
            if not isinstance(old, dict):
                continue
            before, after = old.get("status"), state[url]["status"]
            if before == "ok" and after == "bad":
                changes.append(("NEW_BAD", url, "ok->bad"))
            elif before == "bad" and after == "ok":
                changes.append(("RECOVERED", url, "bad->ok"))
    write_state(state_path, state)
    return state, changes, previous is None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--state", type=Path, default=Path("./state/link-health-last.json"))
    parser.add_argument("--concurrency", type=int, default=8)
    args = parser.parse_args(argv)
    if args.concurrency < 1:
        parser.error("--concurrency must be at least 1")
    if not args.root.is_dir():
        parser.error(f"--root is not a directory: {args.root}")
    try:
        state, changes, initial = run(args.root, args.state, args.concurrency)
    except (ValueError, OSError) as exc:
        print(f"ERROR {exc}", file=sys.stderr)
        return 2
    bad = sum(item["status"] == "bad" for item in state.values())
    if initial:
        print(f"INIT {len(state)} links, {bad} bad")
    else:
        for label, url, transition in changes:
            print(f"{label} {url} ({transition})")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
