#!/usr/bin/env python3
"""把 /data/uploads 的列表缩略图从 400px 重建成 560px。

历史缩略图是 400×300，手机 3 倍屏上被放大后明显发虚。这里只重建
`uploads/thumb/*.jpg` 这份派生缓存，原图一个字节都不动。

用法：
    python scripts/regen_upload_thumbs.py            # 只重建宽度不足的
    python scripts/regen_upload_thumbs.py --force    # 全部重建
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
UPLOAD_DIR = Path(os.environ.get("MENU_DATA_DIR") or ROOT / "data") / "uploads"
THUMB_DIR = UPLOAD_DIR / "thumb"
WIDTH = 560
QUALITY = 78
SOURCE_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".gif")


def find_source(base: str) -> Path | None:
    for ext in SOURCE_EXTS:
        candidate = UPLOAD_DIR / f"{base}{ext}"
        if candidate.exists():
            return candidate
    return None


def current_width(target: Path) -> int:
    try:
        with Image.open(target) as im:
            return im.width
    except Exception:
        return 0


def build(source: Path, target: Path) -> tuple[int, int]:
    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened).convert("RGB")
    if image.width > WIDTH:
        height = max(1, round(image.height * WIDTH / image.width))
        image = image.resize((WIDTH, height), Image.Resampling.LANCZOS)
    # 原子写：先写同目录临时文件再改名，避免重建途中被读到半张图
    tmp = target.with_suffix(".tmp")
    image.save(tmp, "JPEG", quality=QUALITY, optimize=True, progressive=True)
    os.replace(tmp, target)
    return image.size


def main() -> None:
    force = "--force" in sys.argv
    if not THUMB_DIR.exists():
        print(f"没有缩略图目录：{THUMB_DIR}")
        return

    thumbs = sorted(THUMB_DIR.glob("*.jpg"))
    done = skipped = missing = 0
    for target in thumbs:
        if not force and current_width(target) >= WIDTH:
            skipped += 1
            continue
        source = find_source(target.stem)
        if not source:
            missing += 1
            continue
        build(source, target)
        done += 1

    print(f"重建 {done} 张，跳过 {skipped} 张（已达标），缺原图 {missing} 张")
    sizes = [current_width(p) for p in thumbs[:200]]
    widths = sorted({w for w in sizes if w})
    print(f"当前缩略图宽度分布：{widths[:6]}{'…' if len(widths) > 6 else ''}")


if __name__ == "__main__":
    main()
