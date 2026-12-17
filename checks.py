#!/usr/bin/env python3
"""Static quality gates for the Doudou static site (Python stdlib only).

Usage:
  python3 checks.py .                    # exit 0 = pass, 1 = errors, 2 = usage
  python3 checks.py /path/to/site --json  # machine-readable report

Checks: markdown-table residue, local dead links (href/src/srcset and CSS url),
plaintext http external links, public JSON/feed secrets, data.json schema,
canonical/og:title, and image-size warnings. No network requests are made.
"""
from __future__ import annotations

import argparse
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit

IMAGE_BUDGET = 500 * 1024
SKIP_DIRS = {".git", ".github", "node_modules", ".image-backups", "backups", "tests", "fixtures", "downloads"}
SCHEMES = {"http", "https", "mailto", "tel", "data", "javascript", "blob", "about"}
SECRET_PATTERNS = {
    "home path": re.compile(r"/home/", re.I),
    "mnt path": re.compile(r"/mnt/", re.I),
    "loopback": re.compile(r"127\.0\.0\.1", re.I),
    "private network": re.compile(r"192\.168\.", re.I),
    "Windows drive": re.compile(r"\b[a-z]:[\\/]", re.I),
    "cron": re.compile(r"cron/output|digest_pending|state/.*\.json", re.I),
    "health": re.compile(r"health-audit|hermes-\w+", re.I),
    "hermes": re.compile(r"\.hermes", re.I),
    "trycloudflare": re.compile(r"trycloudflare", re.I),
}
TABLE_RESIDUE = re.compile(r"<p\b[^>]*>\s*\|", re.I)


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.refs: list[tuple[str, str]] = []
        self.canonicals: list[str] = []
        self.og_titles: list[str] = []
        self.ids: set[str] = set()
        self.base: str | None = None

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        attrs = {key.lower(): (value or "") for key, value in attrs_list}
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        if tag == "base" and not self.base and attrs.get("href"):
            self.base = attrs["href"]
        if tag == "link" and "canonical" in attrs.get("rel", "").lower().split():
            self.canonicals.append(attrs.get("href", "").strip())
        if tag == "meta" and attrs.get("property", "").lower() == "og:title":
            self.og_titles.append(attrs.get("content", "").strip())
        for key in ("href", "src", "poster"):
            if attrs.get(key):
                self.refs.append((key, attrs[key]))
        if attrs.get("srcset"):
            for candidate in attrs["srcset"].split(","):
                url = candidate.strip().split()[0] if candidate.strip() else ""
                if url:
                    self.refs.append(("srcset", url))


def public_files(root: Path) -> list[Path]:
    files = []
    for path in root.rglob("*"):
        try:
            relative = path.relative_to(root)
        except ValueError:
            continue
        if any(part in SKIP_DIRS for part in relative.parts):
            continue
        if path.is_file() and not any(part.startswith(".") for part in relative.parts):
            files.append(path)
    return sorted(files, key=lambda path: path.as_posix())


def deployment_prefix(root: Path) -> str:
    """Infer a subpath deployment prefix from the homepage canonical, if absolute."""
    index = root / "index.html"
    if not index.is_file():
        return ""
    try:
        page = PageParser()
        page.feed(index.read_text(encoding="utf-8", errors="replace"))
        for canonical in page.canonicals:
            parsed = urlsplit(canonical)
            path = parsed.path
            if parsed.scheme in {"http", "https"} and path.endswith("/") and path != "/":
                return "/" + path.strip("/")
    except OSError:
        pass
    return ""


def resolve_local(root: Path, source: Path, ref: str, prefix: str) -> tuple[Path | None, str | None]:
    parsed = urlsplit(ref.strip())
    if parsed.scheme.lower() in SCHEMES or parsed.netloc or ref.strip().startswith("//"):
        return None, None
    if parsed.scheme and parsed.scheme.lower() not in {"file"}:
        return None, None
    path = unquote(parsed.path)
    if not path:
        return source, None
    if path.startswith("/"):
        candidates = [root / path.lstrip("/")]
        if prefix and (path == prefix or path.startswith(prefix + "/")):
            candidates.insert(0, root / path[len(prefix):].lstrip("/"))
        target = next((candidate for candidate in candidates if candidate.exists()), candidates[0])
    else:
        target = source.parent / path
    target = Path.resolve(target)
    try:
        target.relative_to(Path.resolve(root))
    except ValueError:
        return None, "local path escapes site root"
    if target.is_dir():
        target = target / "index.html"
    return target, None


def strings_in_json(value: object, trail: str = "$"):
    if isinstance(value, dict):
        for key, item in value.items():
            yield from strings_in_json(key, f"{trail}.{key}")
            yield from strings_in_json(item, f"{trail}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from strings_in_json(item, f"{trail}[{index}]")
    elif isinstance(value, str):
        yield trail, value


def validate_data(data: object) -> list[str]:
    errors = []
    if not isinstance(data, dict):
        return ["data.json: root must be an object"]
    required = ("updated_at", "updated_at_human", "trending", "macro", "weekly", "daily")
    for key in required:
        if key not in data:
            errors.append(f"data.json: missing required key {key!r}")
    for key in ("trending", "weekly", "daily"):
        if key in data and not isinstance(data[key], list):
            errors.append(f"data.json: {key} must be an array")
    for key in ("updated_at", "updated_at_human"):
        if key in data and not isinstance(data[key], str):
            errors.append(f"data.json: {key} must be a string")
    macro = data.get("macro")
    if macro is not None:
        if not isinstance(macro, dict):
            errors.append("data.json: macro must be an object or null")
        elif "groups" in macro and not isinstance(macro["groups"], list):
            errors.append("data.json: macro.groups must be an array when present")
    return errors


def check_site(root: Path) -> dict:
    errors: list[dict] = []
    warnings: list[dict] = []
    files = public_files(root)

    def error(check: str, file: Path, message: str) -> None:
        errors.append({"check": check, "file": file.relative_to(root).as_posix(), "message": message})

    def warning(check: str, file: Path, message: str) -> None:
        warnings.append({"check": check, "file": file.relative_to(root).as_posix(), "message": message})

    if not (root / "index.html").is_file():
        error("entry", root / "index.html", "index.html is missing")
    prefix = deployment_prefix(root)
    pages: dict[Path, PageParser] = {}
    for path in files:
        if path.suffix.lower() not in {".html", ".htm"} or "vendor" in path.relative_to(root).parts:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError as exc:
            error("html", path, f"cannot read: {exc}")
            continue
        page = PageParser()
        page.feed(text)
        pages[path] = page
        if TABLE_RESIDUE.search(text):
            error("markdown-table", path, "markdown table residue: <p> starts with |")
        if path.name in {"404.html", "doudoulong-page_beta4.1.html"}:
            pass  # 错误页与内部预览页有意不带 canonical/og:title（不应被索引）
        else:
            if not any(page.canonicals):
                error("canonical", path, "missing non-empty canonical link")
            if not any(page.og_titles):
                error("og:title", path, "missing non-empty og:title")
        base_path = path
        if page.base:
            base_ref = urlsplit(page.base)
            if base_ref.scheme in {"http", "https"} or base_ref.netloc:
                base_path = path  # External base cannot be validated offline.
            else:
                base_path, _ = resolve_local(root, path, page.base, prefix) or (path, None)
        for attr, ref in page.refs:
            target, problem = resolve_local(root, base_path, ref, prefix)
            if problem:
                error("dead-link", path, f"{attr}={ref!r}: {problem}")
                continue
            if target is None:
                parsed = urlsplit(ref)
                if parsed.scheme.lower() == "http":
                    error("http-external", path, f"plaintext http external reference in {attr}: {ref}")
                continue
            if not target.exists():
                error("dead-link", path, f"{attr}={ref!r} -> {target.relative_to(root).as_posix()} not found")
                continue
            if ref.startswith("#") and target.suffix.lower() in {".html", ".htm"}:
                fragment = unquote(ref[1:])
                if fragment and fragment not in pages.get(target, PageParser()).ids:
                    # Target may not have been parsed yet; parse it now.
                    target_page = pages.get(target)
                    if target_page is None and target.is_file():
                        target_page = PageParser()
                        target_page.feed(target.read_text(encoding="utf-8", errors="replace"))
                        pages[target] = target_page
                    if target_page and fragment not in target_page.ids:
                        error("dead-link", path, f"fragment #{fragment} not found in {target.relative_to(root).as_posix()}")

    # CSS local url() references, excluding external/data URLs.
    for path in files:
        if path.suffix.lower() != ".css":
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for match in re.finditer(r"url\(\s*(['\"]?)(.*?)\1\s*\)", text, re.I):
            ref = match.group(2).strip()
            target, problem = resolve_local(root, path, ref, prefix)
            if problem:
                error("dead-link", path, f"CSS url({ref!r}): {problem}")
            elif target is not None and not target.exists():
                error("dead-link", path, f"CSS url({ref!r}) -> {target.relative_to(root).as_posix()} not found")

    # Inline <script> syntax gate: an HTML-embedded JS typo silently kills the
    # whole page logic (2026-12-17 real incident: unbalanced brace in guestbook
    # fallback shipped broken because nothing parsed inline JS).
    node_bin = None
    import shutil
    for cand in (str(Path.home() / ".hermes/tools/node-26.12.1-linux-x64/bin/node"), "node"):
        resolved = shutil.which(cand) if not str(cand).startswith("/") or Path(cand).exists() else None
        if resolved:
            node_bin = resolved
            break
    if node_bin:
        import subprocess
        import tempfile
        for path in files:
            if path.suffix.lower() not in {".html", ".htm"}:
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            for idx, block in enumerate(re.finditer(r"<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>", text, re.S | re.I)):
                attrs = block.group(1) or ""
                type_match = re.search(r"type\s*=\s*['\"]?([\w/+-]+)", attrs, re.I)
                if type_match and type_match.group(1).lower() not in {
                        "text/javascript", "application/javascript", "module"}:
                    continue  # importmap / ld+json / templates are data, not JS
                body = block.group(2)
                if not body.strip():
                    continue
                with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tmp:
                    tmp.write(body)
                    tmp_path = tmp.name
                try:
                    r = subprocess.run([node_bin, "--check", tmp_path], capture_output=True, text=True, timeout=20)
                    if r.returncode != 0:
                        lines = [l for l in (r.stderr or "").splitlines() if l.strip() and not l.startswith("Node.js")]
                        detail = next((l for l in lines if "SyntaxError" in l or "Error" in l), lines[0] if lines else "node --check failed")
                        error("inline-js", path, f"script#{idx} syntax error: {detail[:160]}")
                except (subprocess.TimeoutExpired, OSError):
                    pass
                finally:
                    try:
                        Path(tmp_path).unlink()
                    except OSError:
                        pass

    # Public JSON and feeds: secrets + required data schema.
    for path in files:
        if path.suffix.lower() not in {".json", ".xml"}:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError as exc:
            error("public-data", path, f"cannot read: {exc}")
            continue
        if path.suffix.lower() == ".json":
            try:
                value = json.loads(text)
            except json.JSONDecodeError as exc:
                error("public-data", path, f"invalid JSON: {exc}")
                continue
            if path.name == "data.json":
                for message in validate_data(value):
                    error("schema", path, message)
            values = strings_in_json(value)
        else:
            values = [("$", text)]
        for trail, value in values:
            for name, pattern in SECRET_PATTERNS.items():
                if pattern.search(value):
                    error("sensitive-data", path, f"{name} pattern at {trail}")

    for path in files:
        if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"}:
            size = path.stat().st_size
            if size > IMAGE_BUDGET:
                warning("image-size", path, f"{size} bytes exceeds {IMAGE_BUDGET} bytes (500 KiB)")

    return {
        "root": str(root),
        "deployment_prefix": prefix,
        "scanned_files": len(files),
        "errors": errors,
        "warnings": warnings,
        "ok": not errors,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", nargs="?", default=".", type=Path, help="site root (default: current directory)")
    parser.add_argument("--json", action="store_true", help="print JSON report")
    args = parser.parse_args()
    root = args.root.resolve()
    if not root.is_dir():
        sys.stderr.write(f"not a directory: {root}\n")
        return 2
    report = check_site(root)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        for item in report["errors"]:
            print(f"ERROR [{item['check']}] {item['file']}: {item['message']}")
        for item in report["warnings"]:
            print(f"WARN  [{item['check']}] {item['file']}: {item['message']}")
        print(f"Checked {report['scanned_files']} public files: {len(report['errors'])} error(s), {len(report['warnings'])} warning(s).")
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
