#!/usr/bin/env python3
"""Regression: homepage roadbook entry and self-contained map assets."""
from pathlib import Path
import struct
import sys

ROOT = Path('/home/semperaug/.hermes/profiles/writer/scripts/blog-sync-work')
SOURCE = Path('/home/semperaug/showcase/index_beta5.6.html')

def main():
    errors = []
    for label, path in [('source', SOURCE), ('built', ROOT / 'index.html')]:
        if not path.exists():
            errors.append(f'{label}: missing {path}')
            continue
        text = path.read_text(encoding='utf-8')
        if 'class="roadbook-cta" href="./roadbook/"' not in text:
            errors.append(f'{label}: hero roadbook entry missing')
        if '<a href="./roadbook/">地图路书</a>' not in text:
            errors.append(f'{label}: utility roadbook entry missing')

    entry = ROOT / 'roadbook/index.html'
    if not entry.exists():
        errors.append('roadbook/index.html missing')
    else:
        text = entry.read_text(encoding='utf-8')
        for slug in ('xinchang', 'disney', 'lingang', 'lujiazui', 'shibo-qiantan', 'hengfu-xintiandi', 'longhua-westbund'):
            if f'href="../{slug}/"' not in text:
                errors.append(f'roadbook entry missing card: {slug}')
        if text.count('class="roadbook-card') != 8:
            errors.append('roadbook entry must contain 8 cards including qingming')

    app = ROOT / 'roadbook/app.js'
    if not app.exists():
        errors.append('roadbook/app.js missing')
    else:
        text = app.read_text(encoding='utf-8')
        if './vendor/map-base.webp' not in text:
            errors.append('map must prefer optimized local WebP base image')
        if './vendor/map-base.png' not in text:
            errors.append('map must retain local PNG fallback')
        if 'tile.openstreetmap.org' in text:
            errors.append('map must not request external OSM tiles at runtime')
        if text.count('{ name: "') != 8:
            errors.append('map must contain 8 roadbook markers')

    webp = ROOT / 'roadbook/vendor/map-base.webp'
    if not webp.exists():
        errors.append('roadbook/vendor/map-base.webp missing')
    else:
        data = webp.read_bytes()
        if not data.startswith(b'RIFF') or data[8:12] != b'WEBP':
            errors.append('map-base.webp is not a valid WebP')
        elif len(data) > 600_000:
            errors.append(f'map-base.webp is too large: {len(data)} bytes')

    image = ROOT / 'roadbook/vendor/map-base.png'
    if not image.exists():
        errors.append('roadbook/vendor/map-base.png missing')
    else:
        header = image.read_bytes()[:24]
        if not header.startswith(b'\x89PNG\r\n\x1a\n'):
            errors.append('map-base.png is not a valid PNG')
        elif len(image.read_bytes()) < 100_000:
            errors.append('map-base.png is unexpectedly small')

    if errors:
        print('FAIL')
        for error in errors:
            print(' -', error)
        return 1
    print('PASS: roadbook entry persisted in source + build; map prefers local WebP with PNG fallback; no external tiles')
    return 0

if __name__ == '__main__':
    sys.exit(main())
