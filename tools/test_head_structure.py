#!/usr/bin/env python3
"""Regression: stylesheet links must be direct children of <head>, not nested in <meta>."""
from html.parser import HTMLParser
from pathlib import Path
import sys

ROOT = Path('/home/semperaug/.hermes/profiles/writer/scripts/blog-sync-work')

class HeadAudit(HTMLParser):
    VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'}

    def __init__(self):
        super().__init__()
        self.stack = []
        self.stylesheets = []
        self.json_ld_nesting = 0
        self.max_json_ld_nesting = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'link' and attrs.get('rel') == 'stylesheet':
            parent = self.stack[-1] if self.stack else None
            self.stylesheets.append((attrs.get('href'), parent))
        if tag == 'script' and attrs.get('type') == 'application/ld+json':
            self.json_ld_nesting += 1
            self.max_json_ld_nesting = max(self.max_json_ld_nesting, self.json_ld_nesting)
        if tag not in self.VOID:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag == 'script' and self.json_ld_nesting:
            self.json_ld_nesting -= 1
        if tag in self.stack:
            idx = len(self.stack) - 1 - self.stack[::-1].index(tag)
            self.stack = self.stack[:idx]

def audit(path):
    parser = HeadAudit()
    parser.feed(path.read_text(encoding='utf-8'))
    errors = []
    if parser.max_json_ld_nesting > 1:
        errors.append(f'{path}: JSON-LD nested {parser.max_json_ld_nesting} levels deep')
    for href, parent in parser.stylesheets:
        if parent != 'head':
            errors.append(f'{path}: stylesheet {href} is inside <{parent}>, expected <head>')
    return errors

def main():
    targets = [ROOT / 'roadbook/index.html', ROOT / 'qingming/index.html']
    errors = []
    for target in targets:
        if target.exists():
            errors.extend(audit(target))
    if errors:
        print('FAIL')
        for error in errors:
            print(' -', error)
        return 1
    print(f'PASS: {len(targets)} pages, stylesheets in <head>, no nested JSON-LD')
    return 0

if __name__ == '__main__':
    sys.exit(main())
