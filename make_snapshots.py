#!/usr/bin/env python3
"""豆豆龙 · 静态快照刷新器（发布链的一部分，blog_sync.py 会自动调用）

职责（全部幂等、仅标准库、零网络）：
1. search/index.html  ← 从 search-index.json 生成嵌入快照（兼容流水线的 one_line/kind 字段）
2. search/search-index.json ← 页面 schema 的映射副本（HTTP 模式 fetch 目标）
3. 打印缺可点击来源统计（sources.sources_missing_scan，非致命）

约定：本脚本必须在 blog-sync-work 仓库根目录运行。
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from sources import embed_json_snapshot, sources_missing_scan  # noqa: E402

SITE_BASE = "https://semperaug.github.io/doudou-guestbook/"


def to_clean_url(url: str) -> str:
    u = (url or "").strip()
    for prefix in (SITE_BASE, "https://37373399.xyz/", "http://47.100.170.7:8880/"):
        if u.startswith(prefix):
            u = u[len(prefix):]
    u = u.lstrip("/")
    if re.fullmatch(r"weekly-\d{4}-\d{2}-\d{2}\.html", u) or re.fullmatch(r"daily/\d{4}-\d{2}-\d{2}\.html", u):
        return u
    return ""


def refresh_search() -> int:
    index = json.loads((ROOT / "search-index.json").read_text(encoding="utf-8"))
    entries = []
    for item in index:
        clean = to_clean_url(item.get("url", ""))
        if not clean:
            continue
        entries.append({
            "url": f"./{clean}" if not clean.startswith("daily/") else clean,
            "title": item.get("title", ""),
            "summary": item.get("summary") or item.get("one_line") or "",
            "tags": item.get("tags") or ([item["kind"]] if item.get("kind") else []),
            "date": item.get("date", ""),
        })
    page = ROOT / "search" / "index.html"
    embed_json_snapshot(page, "search-index-data", entries)
    (ROOT / "search" / "search-index.json").write_text(
        json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(entries)


def main() -> int:
    n_search = refresh_search()
    print(f"[snapshots] search entries={n_search}")
    try:
        data = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        missing = sources_missing_scan(data)
        by_kind = {}
        for m in missing:
            by_kind[m.get("kind", "?")] = by_kind.get(m.get("kind", "?"), 0) + 1
        print(f"[sources-scan] 缺可点击来源: {len(missing)} 条 {by_kind}（非致命，待早报 cron 补 url）")
    except Exception as exc:  # 扫描失败不阻塞发布
        print(f"[sources-scan] 跳过: {exc}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
