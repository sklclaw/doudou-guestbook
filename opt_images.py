#!/usr/bin/env python3
"""Idempotent image budgeting with stdlib + Pillow.

Examples:
  python3 opt_images.py roadbook/vendor --budget 500000 --to-webp --dry-run
  python3 opt_images.py qingming/assets promo --budget 500000 --report image-report.json

No machine-specific paths are stored. Backups default to .image-backups beside
 each input directory; pass --backup-dir to keep them outside the published tree.
"""
from __future__ import annotations

import argparse
import io
import json
import os
from pathlib import Path
import shutil
import stat
import sys
import tempfile

try:
    from PIL import Image, ImageOps, UnidentifiedImageError
except ImportError:
    sys.stderr.write("Pillow is required: python3 -m pip install Pillow\n")
    raise SystemExit(2)

SUPPORTED = {".png", ".jpg", ".jpeg", ".webp"}


def positive_int(value: str) -> int:
    number = int(value)
    if number <= 0:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return number


def image_info(path: Path) -> tuple[tuple[int, int], bool]:
    with Image.open(path) as image:
        image.load()
        animated = bool(getattr(image, "is_animated", False))
        size = image.size
    return size, animated


def visual_size(path: Path) -> tuple[int, int]:
    """Dimensions after applying EXIF orientation, matching what users see."""
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).size


def ensure_backup(source: Path, backup_root: Path | None) -> Path:
    backup_root = backup_root or source.parent / ".image-backups"
    backup = backup_root / source.name
    if backup.exists():
        if backup.stat().st_size == 0:
            raise RuntimeError(f"existing backup is empty: {backup}")
        return backup
    backup.parent.mkdir(parents=True, exist_ok=True)
    # Exclusive create avoids overwriting an earlier original on repeated runs.
    with source.open("rb") as src, backup.open("xb") as dst:
        shutil.copyfileobj(src, dst)
    return backup


def encode(image: Image.Image, suffix: str, quality: int) -> bytes:
    buffer = io.BytesIO()
    if suffix == ".webp":
        image.save(buffer, "WEBP", quality=quality, method=6)
    elif suffix == ".png":
        image.save(buffer, "PNG", optimize=True)
    elif suffix in {".jpg", ".jpeg"}:
        rgb = image.convert("RGB") if image.mode in {"RGBA", "P", "LA"} else image
        rgb.save(buffer, "JPEG", quality=quality, optimize=True, progressive=True)
    else:
        raise ValueError(f"unsupported output: {suffix}")
    return buffer.getvalue()


def atomic_write(path: Path, payload: bytes, mode: int | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(payload)
            stream.flush()
            os.fsync(stream.fileno())
        if mode is not None:
            os.chmod(temporary, stat.S_IMODE(mode))
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def process(source: Path, budget: int, quality: int, to_webp: bool,
            dry_run: bool, backup_dir: Path | None, max_width: int | None = None,
            variant_suffix: bool = False) -> dict:
    record = {"file": source.as_posix(), "status": "skipped", "reason": "already within budget"}
    try:
        if source.suffix.lower() not in SUPPORTED:
            return record
        source_size, animated = image_info(source)
        if animated:
            record.update(status="skipped", reason="animated images are not changed")
            return record
        def target_size(size: tuple[int, int]) -> tuple[int, int]:
            if max_width and size[0] > max_width:
                return max_width, max(1, round(size[1] * max_width / size[0]))
            return size
        output = source.with_suffix(".webp") if to_webp else source
        if to_webp and variant_suffix and max_width:
            output = source.with_name(f"{source.stem}-{max_width}.webp")
        if output != source and output.exists():
            # An existing conversion may intentionally use a lower resolution.
            # Reuse it when valid and within budget; otherwise repair its own dimensions.
            source_for_encode = output
            expected = target_size(visual_size(output))
            out_size, out_animated = image_info(output)
            if not out_animated and output.stat().st_size <= budget:
                record.update(status="skipped", output=output.as_posix(), width=expected[0], height=expected[1],
                              reason="existing webp meets its own dimensions and budget")
                return record
        else:
            source_for_encode = source
            expected = target_size(visual_size(source))
        original_bytes = output.stat().st_size if output.exists() else source.stat().st_size
        record.update(original_bytes=original_bytes, width=expected[0], height=expected[1], budget=budget,
                      source_width=visual_size(source_for_encode)[0], source_height=visual_size(source_for_encode)[1],
                      output=output.as_posix())
        if output == source and original_bytes <= budget:
            return record
        if dry_run:
            record.update(status="dry-run", reason="would back up, compress and assert")
            return record

        # 1. Backup before any write. Existing originals are never overwritten.
        backup = ensure_backup(source_for_encode, backup_dir)
        record["backup"] = backup.as_posix()
        output_existed = output.exists()
        previous = output.read_bytes() if output_existed else None
        old_mode = output.stat().st_mode if output.exists() else source.stat().st_mode

        # 2. Encode fully in memory before touching the published file.
        with Image.open(source_for_encode) as opened:
            image = ImageOps.exif_transpose(opened)
            image.load()
            if max_width and image.width > max_width:
                image = image.resize((max_width, max(1, round(image.height * max_width / image.width))), Image.Resampling.LANCZOS)
            if image.size != expected:
                raise RuntimeError(f"dimension mismatch before encode: {image.size} != {expected}")
            payload = encode(image, output.suffix.lower(), quality)

        # 3. Write, then assert actual on-disk dimensions and byte budget.
        atomic_write(output, payload, old_mode)
        actual_size, actual_animated = image_info(output)
        actual_bytes = output.stat().st_size
        if actual_size != expected or actual_animated:
            raise RuntimeError(f"dimension/animation assertion failed: {actual_size}, animated={actual_animated}")
        if actual_bytes > budget:
            raise RuntimeError(f"byte assertion failed: {actual_bytes} > {budget}")
        record.update(status="compressed", reason="dimension and byte assertions passed", bytes=actual_bytes,
                      saved_bytes=original_bytes - actual_bytes,
                      saved_percent=round((original_bytes - actual_bytes) * 100 / original_bytes, 2))
        return record
    except (OSError, RuntimeError, ValueError, UnidentifiedImageError) as error:
        # Roll back a failed replacement from memory; the separate backup remains.
        if not dry_run and "output_existed" in locals():
            try:
                if output_existed and previous is not None:
                    atomic_write(output, previous)
                elif not output_existed and output.exists():
                    output.unlink()
            except OSError:
                pass
        record.update(status="failed", reason=str(error))
        return record


def discover(directories: list[Path]) -> list[Path]:
    found: set[Path] = set()
    for directory in directories:
        if not directory.is_dir():
            raise ValueError(f"not a directory: {directory}")
        for path in directory.rglob("*"):
            if path.is_file() and path.suffix.lower() in SUPPORTED and ".image-backups" not in path.parts:
                found.add(path)
    return sorted(found, key=lambda path: path.as_posix())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("directories", nargs="+", type=Path, help="directories to scan recursively")
    parser.add_argument("--budget", type=positive_int, default=500 * 1024, help="maximum bytes per output file (default: 512000)")
    parser.add_argument("--quality", type=positive_int, default=82, help="WebP/JPEG quality 1-100 (default: 82)")
    parser.add_argument("--to-webp", action="store_true", help="create/repair a same-stem .webp instead of rewriting the source")
    parser.add_argument("--max-width", type=positive_int, help="optional maximum output width; aspect ratio is preserved and asserted")
    parser.add_argument("--variant-suffix", action="store_true", help="append -<max-width> to WebP output stems for responsive naming")
    parser.add_argument("--dry-run", action="store_true", help="report planned work without writing backups or images")
    parser.add_argument("--backup-dir", type=Path, help="backup root; defaults to <input>/.image-backups")
    parser.add_argument("--report", type=Path, help="write a JSON report in addition to stdout")
    args = parser.parse_args()
    if not 1 <= args.quality <= 100:
        parser.error("--quality must be between 1 and 100")

    report = {"budget": args.budget, "max_width": args.max_width, "variant_suffix": args.variant_suffix, "dry_run": args.dry_run, "files": []}
    try:
        sources = discover(args.directories)
        for source in sources:
            if args.to_webp and source.suffix.lower() != ".webp":
                output = source.with_suffix(".webp")
                # Avoid reporting/processing the generated webp twice in one scan.
                record = process(source, args.budget, args.quality, True, args.dry_run, args.backup_dir, args.max_width, args.variant_suffix)
            else:
                record = process(source, args.budget, args.quality, args.to_webp, args.dry_run, args.backup_dir, args.max_width, args.variant_suffix)
            report["files"].append(record)
        # When scanning both PNG and WebP, suppress duplicate generated-output entries.
        unique = {}
        for item in report["files"]:
            key = item.get("output", item["file"])
            unique[key] = item
        report["files"] = list(unique.values())
        report["summary"] = {
            "total": len(report["files"]),
            "compressed": sum(x["status"] == "compressed" for x in report["files"]),
            "failed": sum(x["status"] == "failed" for x in report["files"]),
            "planned": sum(x["status"] == "dry-run" for x in report["files"]),
            "skipped": sum(x["status"] == "skipped" for x in report["files"])
        }
    except ValueError as error:
        sys.stderr.write(str(error) + "\n")
        return 2

    text = json.dumps(report, ensure_ascii=False, indent=2)
    print(text)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(text + "\n", encoding="utf-8")
    return 1 if report["summary"]["failed"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
