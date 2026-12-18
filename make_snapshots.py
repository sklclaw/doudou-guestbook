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


def refresh_guestbook() -> str:
    """用本机凭据抓一次已审核留言，写成同源静态快照（best-effort，失败保留旧文件）。

    留言板页面实时数据走访客自己的匿名 api.github.com；一旦 GitHub 账号被
    风控/限流或访客网络受限，页面会整块失明。发布链里预抓一份 approved
    快照，页面在实时失败时降级到它（guestbook.html 的 catch 分支）。
    """
    from datetime import datetime, timezone
    import subprocess
    import urllib.parse
    import urllib.request
    try:
        cfg = subprocess.run(["git", "config", "remote.origin.url"],
                             capture_output=True, text=True, cwd=ROOT, timeout=10).stdout.strip()
        split = urllib.parse.urlsplit(cfg) if cfg else None
        token = split.password if split and split.password else None
        req = urllib.request.Request(
            "https://api.github.com/repos/semperaug/doudou-guestbook/issues?state=all&labels=guestbook&per_page=100",
            headers={"User-Agent": "doudou-snapshot/1.0", "Accept": "application/vnd.github+json"})
        if token:
            req.add_header("Authorization", "Bearer " + token)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(req, timeout=25) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        if not raw:
            # 账号被风控时 list 端点可能被清空，但单条 issue 仍可读：逐号扫描兜底。
            raw = []
            for num in range(1, 31):
                ireq = urllib.request.Request(
                    f"https://api.github.com/repos/semperaug/doudou-guestbook/issues/{num}",
                    headers={"User-Agent": "doudou-snapshot/1.0", "Accept": "application/vnd.github+json"})
                if token:
                    ireq.add_header("Authorization", "Bearer " + token)
                try:
                    with opener.open(ireq, timeout=15) as iresp:
                        one = json.loads(iresp.read().decode("utf-8"))
                    names = [l.get("name", "") if isinstance(l, dict) else str(l)
                             for l in (one.get("labels") or [])]
                    if isinstance(one, dict) and "guestbook" in names:
                        raw.append(one)
                except Exception:
                    continue
        keep = []
        for issue in raw:
            if not isinstance(issue, dict) or issue.get("pull_request"):
                continue
            labels = [l if isinstance(l, str) else l.get("name", "") for l in issue.get("labels") or []]
            show = False
            if "approved" in labels:
                show = True
            elif issue.get("state") == "closed" and int(issue.get("comments") or 0) > 0:
                # 与前端同规则：closed 且有人工（非 Bot、非本人）回复也展示
                creq = urllib.request.Request(
                    issue["comments_url"] + "?per_page=100",
                    headers={"User-Agent": "doudou-snapshot/1.0", "Accept": "application/vnd.github+json"})
                if token:
                    creq.add_header("Authorization", "Bearer " + token)
                try:
                    with opener.open(creq, timeout=25) as cresp:
                        comments = json.loads(cresp.read().decode("utf-8"))
                    author = (issue.get("user") or {}).get("login", "")
                    show = any(
                        c.get("user") and c["user"].get("type") != "Bot"
                        and c["user"].get("login") != author
                        and "<!-- doudou-moderation -->" not in (c.get("body") or "")
                        and (c.get("body") or "").strip()
                        for c in comments)
                except Exception:
                    show = False
            if not show:
                continue
            user = issue.get("user") or {}
            keep.append({
                "number": issue.get("number"), "title": issue.get("title", ""),
                "body": issue.get("body", ""), "created_at": issue.get("created_at", ""),
                "html_url": issue.get("html_url", ""), "state": issue.get("state", "open"),
                "labels": labels,
                "user": {"login": user.get("login", ""), "name": user.get("name"),
                         "avatar_url": user.get("avatar_url", "")},
            })
        keep.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        # 自托管 API（阿里云 ECS）的已审核留言并入快照（best-effort，失败只跳过）
        try:
            lreq = urllib.request.Request(
                "http://47.100.170.7:8880/api/guestbook/list",
                headers={"User-Agent": "doudou-snapshot/1.0"})
            with opener.open(lreq, timeout=15) as lresp:
                local = json.loads(lresp.read().decode("utf-8"))
            for e in local.get("entries", []):
                structured = "\n".join([
                    "<!-- doudou-guestbook:v1",
                    "name: " + urllib.parse.quote(e.get("name", ""), safe=""),
                    "contact: " + urllib.parse.quote(e.get("contact", ""), safe=""),
                    "message: " + urllib.parse.quote(e.get("body", ""), safe=""), "-->"])
                keep.append({
                    "number": "web-" + e.get("id", ""), "title": "", "body": structured,
                    "created_at": datetime.fromtimestamp(int(e.get("ts", 0)), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "html_url": "", "state": "open", "labels": ["approved"],
                    "user": {"login": "", "name": e.get("name", ""), "avatar_url": ""},
                })
            keep.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
        except Exception:
            pass
        payload = {"generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                   "issues": keep[:20]}
        (ROOT / "guestbook-snapshot.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return f"guestbook approved={len(keep)}"
    except Exception as exc:
        return f"guestbook 快照跳过（保留旧文件）: {str(exc)[:80]}"


def main() -> int:
    n_search = refresh_search()
    print(f"[snapshots] search entries={n_search}")
    print(f"[snapshots] {refresh_guestbook()}")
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
