#!/usr/bin/env python3
"""xmas_inject.py — 把圣诞特效资源对挂到全站正文页（发布链 pre-sanitize 钩子）。

用法：python3 tools/xmas_inject.py [--root .] [--remove]

规则：
  - 注入范围：站点根目录 *.html、daily/*.html、search/index.html（不碰 roadbook/ 等
    demo 子站与 preview-* 目录）。
  - 相对路径按深度补 ../（daily/x.html → ../xmas.css）。
  - 幂等：已有 xmas.js 引用则跳过；--remove 反向摘除（节后下线用）。
"""
from __future__ import annotations

import argparse
import pathlib
import re

LINK_RE = re.compile(r'\s*<link rel="stylesheet" href="[^"]*xmas\.css">')
SCRIPT_RE = re.compile(r'\s*<script defer src="[^"]*xmas\.js"></script>')


def targets(root: pathlib.Path):
    for p in sorted(root.glob("*.html")):
        if p.name.startswith("preview"):
            continue
        yield p, ""
    for sub in ("daily", "search"):
        d = root / sub
        if d.is_dir():
            for p in sorted(d.glob("*.html")):
                yield p, "../"


def inject(root: pathlib.Path, remove: bool) -> tuple[int, int]:
    done = skipped = 0
    for path, rel in targets(root):
        text = path.read_text(encoding="utf-8")
        if remove:
            new = SCRIPT_RE.sub("", LINK_RE.sub("", text))
        else:
            if "xmas.js" in text:
                skipped += 1
                continue
            tags = f'<link rel="stylesheet" href="{rel}xmas.css">\n  <script defer src="{rel}xmas.js"></script>'
            idx = text.lower().rfind("</head>")
            if idx == -1:
                skipped += 1
                continue
            new = text[:idx] + tags + "\n" + text[idx:]
        if new != text:
            path.write_text(new, encoding="utf-8")
            done += 1
        else:
            skipped += 1
    return done, skipped


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=".")
    ap.add_argument("--remove", action="store_true")
    args = ap.parse_args()
    done, skipped = inject(pathlib.Path(args.root), args.remove)
    verb = "摘除" if args.remove else "注入"
    print(f"xmas {verb}: {done} 页更新, {skipped} 页跳过")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
