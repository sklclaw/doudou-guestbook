#!/usr/bin/env python3
"""Offline quality gate for the prebuilt static site (Python standard library only)."""

from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import dataclass
from html.parser import HTMLParser
import json
from pathlib import Path
import posixpath
import re
import sys
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET

DATA_KEYS = {"updated_at", "updated_at_human", "weekly", "daily", "trending", "macro"}
INTERNAL_DATA_KEYS = {
    "cron", "health", "file", "size", "beta", "version", "comments", "tags", "key",
    "files", "bytes", "path", "file_size", "api_key",
}
PUBLIC_SUFFIXES = {".html", ".css", ".js", ".json", ".xml", ".txt", ".md"}
SKIP_DIRS = {".git", ".github", "node_modules", "__pycache__", "tools"}
FEED_NAMES = {"rss.xml", "feed.xml", "atom.xml", "rss.json", "feed.json"}
REFERENCE_ATTRS = {"href", "src", "poster"}


@dataclass(frozen=True)
class Finding:
    check: str
    location: str
    message: str


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.tags: list[tuple[str, dict[str, str]]] = []
        self.ids: set[str] = set()
        self.text_parts: list[str] = []
        self.paragraphs: list[str] = []
        self._paragraph: list[str] | None = None
        self._hidden_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = {k.lower(): (v or "") for k, v in attrs}
        self.tags.append((tag.lower(), values))
        identity = values.get("id")
        if identity:
            self.ids.add(identity)
        if tag.lower() == "a" and values.get("name"):
            self.ids.add(values["name"])
        if tag.lower() in {"script", "style"}:
            self._hidden_depth += 1
        if tag.lower() == "p":
            self._paragraph = []

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in {"script", "style"} and self._hidden_depth:
            self._hidden_depth -= 1
        if tag == "p" and self._paragraph is not None:
            self.paragraphs.append("".join(self._paragraph))
            self._paragraph = None

    def handle_data(self, data: str) -> None:
        if not self._hidden_depth:
            self.text_parts.append(data)
        if self._paragraph is not None:
            self._paragraph.append(data)

    @property
    def text(self) -> str:
        return "\n".join(self.text_parts)

    def metas(self, key: str) -> list[str]:
        result = []
        for tag, attrs in self.tags:
            if tag == "meta" and any(attrs.get(attr, "").lower() == key.lower()
                                     for attr in ("name", "property", "itemprop")):
                result.append(attrs.get("content", ""))
        return result

    def link_rels(self, rel: str) -> list[dict[str, str]]:
        return [attrs for tag, attrs in self.tags if tag == "link"
                and rel.lower() in attrs.get("rel", "").lower().split()]


class Validator:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()
        self.findings: list[Finding] = []
        self.pages: dict[Path, PageParser] = {}
        self.files: list[Path] = []
        self.base_url = ""
        self.formal: list[Path] = []

    def error(self, check: str, path: Path | str, message: str) -> None:
        location = self.display(path)
        self.findings.append(Finding(check, location, message))

    def display(self, path: Path | str) -> str:
        if isinstance(path, str):
            return path
        try:
            return path.relative_to(self.root).as_posix()
        except ValueError:
            return str(path)

    def read_text(self, path: Path) -> str:
        return path.read_text(encoding="utf-8-sig")

    def discover(self) -> None:
        for path in sorted(self.root.rglob("*")):
            relative = path.relative_to(self.root)
            if any(part in SKIP_DIRS for part in relative.parts):
                continue
            if path.is_file():
                self.files.append(path)
        html_files = [p for p in self.files if p.suffix.lower() == ".html"]
        for path in html_files:
            parser = PageParser()
            try:
                parser.feed(self.read_text(path))
                parser.close()
            except Exception as exc:
                self.error("html", path, f"cannot parse HTML: {exc}")
            self.pages[path] = parser
        self.formal = [p for p in html_files if not self.is_preview(p) and p.name != "404.html"]
        if not self.formal:
            self.error("sitemap", ".", "no formal HTML pages found")

    def is_preview(self, path: Path) -> bool:
        return any("preview" in part.lower() or "beta" in part.lower()
                   for part in path.relative_to(self.root).parts)

    def discover_base_url(self) -> None:
        robots = self.root / "robots.txt"
        if robots.is_file():
            match = re.search(r"(?im)^\s*Sitemap:\s*(\S+)", self.read_text(robots))
            if match:
                parts = urlsplit(match.group(1))
                if parts.scheme in {"http", "https"} and parts.netloc:
                    self.base_url = self.join_url(
                        f"{parts.scheme}://{parts.netloc}", posixpath.dirname(parts.path).strip("/"))
                    return
        sitemap = self.root / "sitemap.xml"
        if sitemap.is_file():
            try:
                locations = [node.text or "" for node in ET.parse(sitemap).iter()
                             if node.tag.rsplit("}", 1)[-1] == "loc"]
                if locations:
                    parts = urlsplit(locations[0])
                    self.base_url = self.join_url(
                        f"{parts.scheme}://{parts.netloc}", posixpath.dirname(parts.path).strip("/"))
            except ET.ParseError:
                pass
        if not self.base_url:
            self.error("sitemap", "robots.txt", "cannot determine site base URL from robots.txt or sitemap.xml")

    def join_url(self, base: str, relative: str) -> str:
        return base.rstrip("/") + "/" + relative.strip("/")

    def expected_url(self, path: Path) -> str:
        relative = path.relative_to(self.root).as_posix()
        if relative == "index.html":
            relative = ""
        return self.join_url(self.base_url, relative)

    def check_metadata(self) -> None:
        for path in self.formal:
            parser = self.pages[path]
            canonical = parser.link_rels("canonical")
            if len(canonical) != 1:
                self.error("canonical", path, f"expected exactly one canonical, found {len(canonical)}")
            elif canonical[0].get("href") != self.expected_url(path):
                self.error("canonical", path,
                           f"canonical {canonical[0].get('href')!r} != {self.expected_url(path)!r}")
            og_url = parser.metas("og:url")
            if len(og_url) != 1 or og_url[0] != self.expected_url(path):
                self.error("og", path, f"expected one og:url={self.expected_url(path)!r}, found {og_url!r}")
            for required in ("og:title", "og:description", "og:type"):
                if not any(parser.metas(required)):
                    self.error("og", path, f"missing non-empty {required}")

    def robots_is_noindex(self, parser: PageParser) -> bool:
        return any("noindex" in value.lower() for value in parser.metas("robots"))

    def check_preview_noindex(self) -> None:
        for path, parser in self.pages.items():
            if self.is_preview(path) and not self.robots_is_noindex(parser):
                self.error("noindex", path, "preview/beta page must contain robots noindex")

    def target_page(self, raw: str, source: Path) -> Path | None:
        """Return a repository target, or None for external/special/unknown URLs."""
        value = raw.strip()
        if not value or value.startswith("#"):
            return source
        parts = urlsplit(value)
        if parts.scheme.lower() in {"mailto", "tel", "data", "javascript", "about"}:
            return None
        if parts.scheme.lower() not in {"", "http", "https"}:
            return None
        if parts.netloc:
            if self.base_url:
                base = urlsplit(self.base_url)
                if parts.netloc.lower() != base.netloc.lower():
                    return None
                prefix = base.path + "/"
                if not parts.path.startswith(prefix):
                    return None
                relative = parts.path[len(prefix):]
            else:
                return None
        else:
            if parts.path.startswith("/"):
                base_path = urlsplit(self.base_url).path if self.base_url else ""
                if base_path and parts.path.startswith(base_path.rstrip("/") + "/"):
                    relative = parts.path[len(base_path.rstrip("/")):]
                else:
                    relative = parts.path.lstrip("/")
            else:
                relative = posixpath.join(source.parent.relative_to(self.root).as_posix(), parts.path)
        relative = posixpath.normpath(unquote(relative)).lstrip("/")
        if relative in {"", "."}:
            relative = "index.html"
        if relative.endswith("/"):
            relative += "index.html"
        return self.root / relative

    def check_links(self) -> None:
        for path, parser in self.pages.items():
            if self.is_preview(path):
                continue
            for tag, attrs in parser.tags:
                for attr in REFERENCE_ATTRS.intersection(attrs):
                    raw = attrs[attr].strip()
                    if not raw:
                        continue
                    parts = urlsplit(raw)
                    scheme = parts.scheme.lower()
                    external = scheme in {"http", "https"} or raw.startswith("//")
                    if external:
                        base = urlsplit(self.base_url) if self.base_url else None
                        same_origin = bool(base and parts.netloc.lower() == base.netloc.lower())
                        if tag == "a" and attr == "href" and not same_origin and scheme == "http":
                            self.error("http-link", path, f"insecure HTTP link: {raw}")
                        if not same_origin:
                            continue
                    target = self.target_page(raw, path)
                    if target is None:
                        continue
                    try:
                        target.resolve().relative_to(self.root)
                    except ValueError:
                        self.error("link", path, f"link escapes repository: {raw}")
                        continue
                    if not target.exists():
                        self.error("link", path, f"missing target for {raw!r}: {self.display(target)}")
                        continue
                    fragment = unquote(parts.fragment)
                    if fragment and target.suffix.lower() == ".html":
                        target_parser = self.pages.get(target)
                        if target_parser is None and target.is_file():
                            target_parser = PageParser()
                            target_parser.feed(self.read_text(target))
                        if target_parser and fragment not in target_parser.ids:
                            self.error("anchor", path, f"missing anchor #{fragment} in {self.display(target)}")

    def check_data(self) -> None:
        path = self.root / "data.json"
        if not path.is_file():
            self.error("data", "data.json", "missing data.json")
            return
        try:
            data = json.loads(self.read_text(path))
        except (ValueError, OSError) as exc:
            self.error("data", "data.json", f"invalid JSON: {exc}")
            return
        if not isinstance(data, dict):
            self.error("data", "data.json", "top level must be an object")
            return
        missing = DATA_KEYS - data.keys()
        extra = data.keys() - DATA_KEYS
        if missing:
            self.error("data", "data.json", f"missing top-level keys: {sorted(missing)}")
        if extra:
            self.error("data", "data.json", f"non-whitelisted top-level keys: {sorted(extra)}")
        seen: set[tuple[str, str]] = set()

        def walk(value: object, trail: str) -> None:
            if isinstance(value, dict):
                for key, child in value.items():
                    if key.lower() in INTERNAL_DATA_KEYS and (trail, key) not in seen:
                        seen.add((trail, key))
                        self.error("data", "data.json", f"internal field {trail + key}")
                    walk(child, trail + key + ".")
            elif isinstance(value, list):
                for child in value:
                    walk(child, trail + "[].")

        walk(data, "")

    def check_weekly_tables(self) -> None:
        for path in self.formal:
            if not re.fullmatch(r"weekly-.*\.html", path.name):
                continue
            for paragraph in self.pages[path].paragraphs:
                text = paragraph.strip()
                if text.startswith("|") and text.endswith("|") and text.count("|") >= 3:
                    self.error("weekly-table", path, f"unrendered pipe table in <p>: {text[:100]}")

    def check_public_text(self) -> None:
        # Include this machine's actual home/scratch paths in addition to portable signatures.
        dynamic_paths = [re.escape(str(Path.home())), re.escape(str(Path.cwd()))]
        path_pattern = re.compile(
            r"(?:/(?:home|Users|mnt|tmp|var/tmp|private/var/folders)/|(?<![\w])[A-Za-z]:\\|\\\\[A-Za-z0-9_$-][A-Za-z0-9_.$-]*\\[A-Za-z0-9_.$-]+\\)"
            + "|" + "|".join(dynamic_paths), re.IGNORECASE)
        private_network = re.compile(
            r"(?<![\d.])(?:10(?:\.\d{1,3}){3}|127(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}"
            r"|169\.254(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?![\d.])"
            r"|(?<![\w.-])(?:localhost|[\w-]+\.local)(?![\w.-])"
            r"|(?<![\w:])(?:::1|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:)(?![\w:])"
            r"|(?:https?://)?(?:[a-z0-9-]+\.)?(?:trycloudflare\.com|ngrok(?:-free)?\.app|ngrok\.io|loca\.lt|serveo\.net)",
            re.IGNORECASE)
        for path in self.files:
            if path.suffix.lower() not in PUBLIC_SUFFIXES:
                continue
            try:
                if path.suffix.lower() == ".html" and path in self.pages:
                    text = self.pages[path].text
                else:
                    text = self.read_text(path)
            except (UnicodeError, OSError):
                continue
            for label, pattern in (("local filesystem path", path_pattern),
                                   ("private address/tunnel", private_network)):
                match = pattern.search(text)
                if match:
                    self.error("public-text", path, f"contains {label}: {match.group(0)[:120]!r}")

    def check_sitemap(self) -> None:
        path = self.root / "sitemap.xml"
        if not path.is_file():
            self.error("sitemap", "sitemap.xml", "missing sitemap.xml")
            return
        try:
            root = ET.parse(path).getroot()
        except (ET.ParseError, OSError) as exc:
            self.error("sitemap", "sitemap.xml", f"invalid XML: {exc}")
            return
        if root.tag.rsplit("}", 1)[-1] != "urlset":
            self.error("sitemap", "sitemap.xml", f"root must be urlset, got {root.tag}")
        locations = [(node.text or "").strip() for node in root.iter()
                     if node.tag.rsplit("}", 1)[-1] == "loc"]
        if len(locations) != len(set(locations)):
            self.error("sitemap", "sitemap.xml", "duplicate <loc> entries")
        if not self.base_url:
            return
        expected = {self.expected_url(page) for page in self.formal}
        actual = set(locations)
        for url in sorted(expected - actual):
            self.error("sitemap", "sitemap.xml", f"formal page missing from sitemap: {url}")
        for url in sorted(actual - expected):
            self.error("sitemap", "sitemap.xml", f"sitemap URL is not a formal page: {url}")

    def check_feeds(self) -> None:
        candidates = {p for p in self.files if p.name.lower() in FEED_NAMES}
        for path, parser in self.pages.items():
            for link in parser.link_rels("alternate"):
                mime = link.get("type", "").lower()
                if mime in {"application/rss+xml", "application/atom+xml", "application/feed+json"}:
                    target = self.target_page(link.get("href", ""), path)
                    if target and target.is_file():
                        candidates.add(target)
        for path in sorted(candidates):
            try:
                if path.suffix.lower() == ".json":
                    self.parse_json_feed(path)
                else:
                    self.parse_xml_feed(path)
            except (ValueError, ET.ParseError, OSError) as exc:
                self.error("feed", path, f"invalid feed: {exc}")

    def parse_xml_feed(self, path: Path) -> None:
        root = ET.parse(path).getroot()
        kind = root.tag.rsplit("}", 1)[-1].lower()
        if kind == "rss":
            channel = root.find("channel")
            if channel is None or not (channel.findtext("title") or "").strip():
                raise ValueError("RSS requires channel/title")
            if channel.find("item") is None:
                raise ValueError("RSS channel requires at least one item")
        elif kind == "feed":
            if not (root.findtext("{http://www.w3.org/2005/Atom}title") or "").strip():
                raise ValueError("Atom requires title")
            if root.find("{http://www.w3.org/2005/Atom}entry") is None:
                raise ValueError("Atom requires at least one entry")
        else:
            raise ValueError(f"unknown XML feed root: {root.tag}")

    def parse_json_feed(self, path: Path) -> None:
        data = json.loads(self.read_text(path))
        if not isinstance(data, dict) or data.get("version") not in {
            "https://jsonfeed.org/version/1", "https://jsonfeed.org/version/1.1",
        }:
            raise ValueError("JSON Feed version must be 1 or 1.1")
        if not isinstance(data.get("title"), str) or not data["title"].strip():
            raise ValueError("JSON Feed requires title")
        if not isinstance(data.get("items"), list) or not data["items"]:
            raise ValueError("JSON Feed requires non-empty items")
        for index, item in enumerate(data["items"]):
            if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]:
                raise ValueError(f"item {index} requires non-empty id")
            if not any(isinstance(item.get(key), str) and item[key]
                       for key in ("content_html", "content_text", "url")):
                raise ValueError(f"item {index} requires content or url")

    def run(self) -> list[Finding]:
        self.discover()
        self.discover_base_url()
        self.check_metadata()
        self.check_preview_noindex()
        self.check_links()
        self.check_data()
        self.check_weekly_tables()
        self.check_public_text()
        self.check_sitemap()
        self.check_feeds()
        return self.findings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1],
                        help="site repository root (default: script's repository)")
    parser.add_argument("--json", action="store_true", help="emit machine-readable findings")
    parser.add_argument("--max-details", type=int, default=15,
                        help="maximum examples per check in text mode (default: 15)")
    args = parser.parse_args(argv)
    if not args.root.is_dir():
        parser.error(f"--root is not a directory: {args.root}")
    findings = Validator(args.root).run()
    counts = Counter(item.check for item in findings)
    if args.json:
        print(json.dumps({"root": str(args.root.resolve()), "failed": bool(findings),
                          "counts": dict(sorted(counts.items())),
                          "findings": [item.__dict__ for item in findings]},
                         ensure_ascii=False, indent=2))
    else:
        print(f"Validated {args.root.resolve()}")
        print(f"Result: {'FAIL' if findings else 'PASS'} ({len(findings)} findings)")
        for check, count in sorted(counts.items()):
            print(f"  {check}: {count}")
            shown = 0
            for item in findings:
                if item.check == check and shown < args.max_details:
                    print(f"    {item.location}: {item.message}")
                    shown += 1
            if count > shown:
                print(f"    ... {count - shown} more (use --json for all findings)")
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
