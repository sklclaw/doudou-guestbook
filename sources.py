#!/usr/bin/env python3
"""Source handling for the Doudou static blog.

The ``sources`` field is optional and backward compatible::

    "sources": [{"name": "Example", "url": "https://example.com/a", "published_at": "2026-12-17"}]

Legacy ``url`` / ``source_url`` fields are still recognised.  A legacy item with
only a human-readable ``source`` renders normally, but is reported by
``sources_missing_scan`` because a clickable source cannot be invented.

Only public HTTPS URLs are rendered.  For compatibility with old data, http URLs
are upgraded to https; localhost, private/local names, IP literals, credentials
and non-HTTPS schemes are discarded.
"""

from __future__ import annotations

import argparse
import html
import ipaddress
import json
import re
import sys
from pathlib import Path
from typing import Any, Iterable, Iterator
from urllib.parse import urlsplit

SOURCE_FIELDS = ("name", "url", "published_at")
_WEEKLY_URL_RE = re.compile(r"^\.?/?weekly-\d{4}-\d{2}-\d{2}\.html(?:[?#].*)?$")


def _text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def _is_ip_literal(host: str) -> bool:
    try:
        ipaddress.ip_address(host.strip("[]"))
        return True
    except ValueError:
        return False


def normalize_https_url(value: Any, *, upgrade_http: bool = True) -> str:
    """Return a safe public HTTPS URL, or an empty string.

    ``http`` is upgraded by default so historical source data does not silently
    disappear.  Set ``upgrade_http=False`` when the publishing policy requires
    strict rejection instead.
    """

    raw = _text(value)
    if not raw:
        return ""
    if raw.startswith("//"):
        raw = "https:" + raw
    elif upgrade_http and raw.lower().startswith("http://"):
        raw = "https://" + raw[7:]

    if "\\" in raw:
        return ""
    try:
        parsed = urlsplit(raw)
        host = (parsed.hostname or "").lower().rstrip(".")
        _ = parsed.port  # Reject malformed ports early.
    except ValueError:
        return ""

    if parsed.scheme.lower() != "https" or not host:
        return ""
    if parsed.username or parsed.password:
        return ""
    if host == "localhost" or host.endswith(".localhost") or host.endswith(".local"):
        return ""
    if _is_ip_literal(host) or ":" in host:  # IPv6 and other non-DNS hosts
        return ""
    if "." not in host:
        return ""
    if any(ch.isspace() for ch in raw):
        return ""
    return raw


def normalize_sources(item: dict[str, Any], *, upgrade_http: bool = True) -> list[dict[str, str]]:
    """Normalise an item's sources, including legacy URL fields.

    Invalid entries are skipped.  Duplicate URLs are removed while preserving
    their original order.  The returned objects always contain all three keys.
    """

    if not isinstance(item, dict):
        return []

    fallback_name = _text(item.get("source"))
    candidates: list[Any] = []
    raw_sources = item.get("sources")
    if isinstance(raw_sources, list):
        candidates.extend(raw_sources)
    elif isinstance(raw_sources, dict):
        candidates.append(raw_sources)

    # Backward compatibility with the old single-link shape.
    for key in ("url", "source_url"):
        if item.get(key):
            candidates.append({"name": fallback_name, "url": item[key], "published_at": ""})
    if not candidates and fallback_name.lower().startswith(("https://", "http://")):
        candidates.append({"name": fallback_name, "url": fallback_name, "published_at": ""})

    result: list[dict[str, str]] = []
    seen: set[str] = set()
    for candidate in candidates:
        if isinstance(candidate, str):
            candidate = {"name": fallback_name, "url": candidate}
        if not isinstance(candidate, dict):
            continue
        url = normalize_https_url(candidate.get("url"), upgrade_http=upgrade_http)
        if not url or url in seen:
            continue
        name = _text(candidate.get("name")) or fallback_name
        if not name:
            name = urlsplit(url).hostname or "查看原文"
        result.append({
            "name": name,
            "url": url,
            "published_at": _text(candidate.get("published_at")),
        })
        seen.add(url)
    return result


def normalize_item_sources(item: dict[str, Any], *, upgrade_http: bool = True) -> dict[str, Any]:
    """Return a shallow copy with an optional, normalised ``sources`` field.

    Items with no usable source are copied unchanged.  This is intentional:
    callers can distinguish old/missing data from newly enriched data.
    """

    if not isinstance(item, dict):
        return item
    sources = normalize_sources(item, upgrade_http=upgrade_http)
    if not sources:
        return dict(item)
    enriched = dict(item)
    enriched["sources"] = sources
    return enriched


def iter_daily_items(data: dict[str, Any]) -> Iterator[tuple[str, dict[str, Any]]]:
    """Yield ``(date, item)`` for grouped and legacy flat daily data."""

    daily = data.get("daily", []) if isinstance(data, dict) else []
    if not isinstance(daily, list):
        return
    for group in daily:
        if not isinstance(group, dict):
            continue
        group_date = _text(group.get("date"))
        items = group.get("items")
        if isinstance(items, list):
            for item in items:
                if isinstance(item, dict):
                    yield group_date or _text(item.get("date")), item
        else:
            # Legacy shape: daily contains the items directly.
            yield group_date or _text(group.get("date")), group


def iter_weekly_items(data: dict[str, Any]) -> Iterator[tuple[str, dict[str, Any]]]:
    weekly = data.get("weekly", []) if isinstance(data, dict) else []
    if not isinstance(weekly, list):
        return
    for item in weekly:
        if isinstance(item, dict):
            yield _text(item.get("date")), item


def _entry_label(kind: str, date: str, item: dict[str, Any]) -> str:
    if kind == "daily":
        number = item.get("num")
        prefix = f"#{number}" if number not in (None, "") else "项"
        return f"daily {date or '日期未知'} {prefix}：{_text(item.get('title')) or '未命名'}"
    title = _text(item.get("title")) or "未命名"
    return f"weekly {date or '日期未知'}：{title}"


def sources_missing_scan(data: dict[str, Any], *, upgrade_http: bool = True) -> list[dict[str, str]]:
    """Return every daily/weekly item without a usable clickable source.

    The result is JSON-serialisable and contains no filesystem paths.  It is
    suitable for CI logs, an editor dashboard, or a pre-publication gate.
    """

    missing: list[dict[str, str]] = []
    for kind, iterator in (("daily", iter_daily_items(data)), ("weekly", iter_weekly_items(data))):
        for date, item in iterator:
            if normalize_sources(item, upgrade_http=upgrade_http):
                continue
            missing.append({
                "kind": kind,
                "date": date,
                "title": _text(item.get("title")),
                "label": _entry_label(kind, date, item),
                "reason": "缺少可用的公开 HTTPS 来源链接",
            })
    return missing


def render_sources(item: dict[str, Any], *, upgrade_http: bool = True) -> str:
    """Render one source per line as safe HTML.

    Every external anchor is HTTPS and uses ``target=_blank`` plus
    ``rel=noopener noreferrer``.  Missing sources have an explicit non-link
    fallback so old data still renders without inventing a destination.
    """

    sources = normalize_sources(item, upgrade_http=upgrade_http)
    if not sources:
        return '<span class="source-missing">来源待补（旧数据未提供链接）</span>'

    rows: list[str] = []
    for source in sources:
        name = html.escape(source["name"], quote=True)
        url = html.escape(source["url"], quote=True)
        published = source["published_at"]
        date_html = ""
        if published:
            safe_date = html.escape(published, quote=True)
            date_html = f' <time class="source-date" datetime="{safe_date}">{safe_date}</time>'
        rows.append(
            f'<li class="source-item"><a href="{url}" target="_blank" '
            f'rel="noopener noreferrer">{name}</a>{date_html}</li>'
        )
    return '<ul class="source-list">' + "".join(rows) + "</ul>"


def render_daily_item(item: dict[str, Any], index: int = 0, *, upgrade_http: bool = True) -> str:
    """Render a complete daily item for drop-in use by the existing generator."""

    try:
        number = int(item.get("num", index + 1))
    except (TypeError, ValueError):
        number = index + 1
    title = html.escape(_text(item.get("title")) or "未命名早报项", quote=True)
    tag = html.escape(_text(item.get("tag")), quote=True)
    summary = html.escape(_text(item.get("summary")), quote=True)
    tag_html = f'<span class="daily-tag">{tag}</span>' if tag else ""
    summary_html = f'<p class="daily-summary">{summary}</p>' if summary else ""
    return (
        '<li class="daily-item">'
        f'<div class="daily-item-head"><span class="daily-num">{number:02d}</span>'
        f'<h3 class="daily-title">{title}</h3>{tag_html}</div>'
        f'{summary_html}<div class="daily-sources">{render_sources(item, upgrade_http=upgrade_http)}</div>'
        '</li>'
    )


def render_daily_items(items: Iterable[dict[str, Any]], *, upgrade_http: bool = True) -> str:
    return '<ul class="daily-list">' + "".join(
        render_daily_item(item, index, upgrade_http=upgrade_http)
        for index, item in enumerate(items)
    ) + "</ul>"


def load_data(path: str | Path) -> dict[str, Any]:
    with Path(path).open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("data.json 顶层必须是对象")
    return data


def embed_json_snapshot(page: str | Path, marker_id: str, data: Any) -> bool:
    """Replace a bounded ``application/json`` script with a JSON snapshot.

    This lets archive/search work under ``file://`` where browsers forbid
    ``fetch`` of local JSON.  The source page remains the single source of
    truth; run this after data generation.  Returns True when content changed.
    """

    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]*", marker_id):
        raise ValueError("marker_id 只能包含字母、数字、下划线和连字符")
    page_path = Path(page)
    original = page_path.read_text(encoding="utf-8")
    pattern = re.compile(
        rf'(<script\s+type="application/json"\s+id="{re.escape(marker_id)}"\s*>)(.*?)(</script>)',
        re.DOTALL,
    )
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # Prevent a data value from terminating the script element.
    payload = payload.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    updated, count = pattern.subn(lambda match: match.group(1) + payload + match.group(3), original, count=1)
    if count != 1:
        raise ValueError(f"页面中找不到唯一的 JSON marker：{marker_id}")
    if updated == original:
        return False
    page_path.write_text(updated, encoding="utf-8")
    return True


def _json_default(value: Any) -> str:
    return str(value)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="豆豆龙来源增强、缺来源扫描与静态快照工具")
    sub = parser.add_subparsers(dest="command", required=True)

    scan = sub.add_parser("scan", help="扫描 daily/weekly 缺来源条目")
    scan.add_argument("data", help="data.json 路径")
    scan.add_argument("--json", action="store_true", help="输出 JSON")
    scan.add_argument("--fail-on-missing", action="store_true", help="有缺来源条目时返回 2")
    scan.add_argument("--strict-https", action="store_true", help="不自动升级 http，直接拒绝")

    embed = sub.add_parser("embed", help="把 data.json 嵌入页面，供 file:// 使用")
    embed.add_argument("page", help="HTML 页面路径")
    embed.add_argument("data", help="data.json 路径")
    embed.add_argument("--id", required=True, help="页面中的 JSON script id")

    args = parser.parse_args(argv)
    upgrade_http = not getattr(args, "strict_https", False)
    if args.command == "scan":
        missing = sources_missing_scan(load_data(args.data), upgrade_http=upgrade_http)
        if args.json:
            print(json.dumps(missing, ensure_ascii=False, indent=2, default=_json_default))
        else:
            if missing:
                for row in missing:
                    print(f"[缺来源] {row['label']}")
                print(f"合计：{len(missing)} 条")
            else:
                print("来源扫描通过：daily/weekly 均有可用 HTTPS 来源。")
        return 2 if args.fail_on_missing and missing else 0

    if args.command == "embed":
        changed = embed_json_snapshot(args.page, args.id, load_data(args.data))
        print("快照已更新。" if changed else "快照已是最新。")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
