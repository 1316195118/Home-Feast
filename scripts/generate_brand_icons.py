#!/usr/bin/env python3
"""Generate crisp PWA icons from the same bowl-and-steam brand mark."""

import io
import json
import struct
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw


def write_multisize_ico(source: Image.Image, target: Path, sizes: list[int]) -> None:
    """手写 ICO 容器打包多个 PNG 条目。
    Pillow 的 Image.save(format='ICO', sizes=[...]) 在 RGBA 图上只写入第一个条目，
    导致 High-DPI 标签页把 16x16 放大、LOGO 发糊，故显式构造目录表。"""
    entries = []
    for size in sizes:
        buf = io.BytesIO()
        source.resize((size, size), Image.Resampling.LANCZOS).save(buf, "PNG", optimize=True)
        entries.append((size, buf.getvalue()))
    out = io.BytesIO()
    out.write(struct.pack("<HHH", 0, 1, len(entries)))
    offset = 6 + 16 * len(entries)
    for size, png in entries:
        out.write(struct.pack("<BBBBHHII", size or 0, size or 0, 0, 0, 1, 32, len(png), offset))
        offset += len(png)
    for _, png in entries:
        out.write(png)
    target.write_bytes(out.getvalue())


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "web" / "public"


def draw_icon(size: int, fill: float = 0.78) -> Image.Image:
    # 设计坐标按 56×56 网格写（最大到 57），先铺满一块 58 网格的画布，
    # 再整体缩到画布 fill（默认 82%）居中 —— iOS / Android 主屏四周留白才均匀。
    # 曾经 scale 写死 4、画布按 size*4，512 时图形只占 9%，重生成会把图标缩成一小块；
    # 反过来按 s/56 铺满，碗底（y=57）又会贴边被裁。所以用「网格画布 + 统一缩放」两段式。
    scale = 4
    grid = 58
    s = grid * scale
    image = Image.new("RGBA", (s, s), "#faf6ef")
    draw = ImageDraw.Draw(image)
    bg = (197, 90, 60, 255)
    ink = (98, 86, 74, 255)
    cream = (250, 246, 239, 255)
    rice = (239, 216, 169, 255)
    green = (109, 145, 119, 255)
    tomato = (216, 88, 61, 255)

    draw.rounded_rectangle((2 * scale, 2 * scale, s - 2 * scale, s - 2 * scale), radius=20 * scale, fill=cream)
    draw.ellipse((10 * scale, 7 * scale, 54 * scale, 51 * scale), fill=(247, 230, 210, 255))
    for x, offset in ((24, 0), (32, 2), (40, 0)):
        draw.arc(
            ((x - 5) * scale, (16 + offset) * scale, (x + 3) * scale, (29 + offset) * scale),
            200,
            310,
            fill=(192, 90, 60, 180),
            width=max(2, round(2.4 * scale)),
        )
    draw.line(((41 * scale, 11 * scale), (55 * scale, 25 * scale)), fill=ink, width=round(2.4 * scale))
    draw.line(((46 * scale, 8 * scale), (57 * scale, 19 * scale)), fill=ink, width=round(2.2 * scale))
    draw.pieslice((17 * scale, 21 * scale, 49 * scale, 44 * scale), 180, 360, fill=rice, outline=(164, 70, 44, 255), width=round(1.8 * scale))
    draw.pieslice((12 * scale, 27 * scale, 54 * scale, 57 * scale), 0, 180, fill=(207, 107, 76, 255), outline=(164, 70, 44, 255), width=round(1.8 * scale))
    draw.line((12 * scale, 34 * scale, 54 * scale, 34 * scale), fill=bg, width=round(3 * scale))
    draw.ellipse((19 * scale, 25 * scale, 27 * scale, 33 * scale), fill=tomato)
    draw.ellipse((23 * scale, 21 * scale, 29 * scale, 25 * scale), fill=green)

    # 收尾：裁到实际可见内容，再等比缩到画布 fill 并居中。
    # 原设计在 56 网格里偏右偏下（左留白 23%、右 9%、顶 19%、底 11%），
    # 直接按网格缩放会让主屏图标看起来"歪着偏小"，所以统一做一次居中收口。
    box = max(1, int(size * fill))
    diff = ImageChops.difference(
        image.convert("RGB"),
        Image.new("RGB", image.size, image.convert("RGB").getpixel((0, 0))),
    ).convert("L").point(lambda v: 255 if v > 12 else 0)
    bbox = diff.getbbox()
    work = image.crop(bbox) if bbox else image
    w, h = work.size
    ratio = min(box / w, box / h)
    nw, nh = max(1, round(w * ratio)), max(1, round(h * ratio))
    out = Image.new("RGBA", (size, size), "#faf6ef")
    out.alpha_composite(work.resize((nw, nh), Image.Resampling.LANCZOS),
                        ((size - nw) // 2, (size - nh) // 2))
    return out


def main() -> None:
    outputs = {}
    # 只生成运行时真正引用的图标。icon-192/512 曾与 logo-192/512 逐字节重复，已移除。
    for name, size in (
        ("apple-touch-icon.png", 180),
        ("logo-192.png", 192),
        ("logo-512.png", 512),
    ):
        path = PUBLIC / name
        draw_icon(size).save(path, "PNG", optimize=True)
        outputs[name] = path
        print(path)

    # maskable 版：主体缩到中心 80% 安全区，避免 Android 圆形遮罩裁切筷子/碗沿。
    # 用 fill=0.9 让安全区内更饱满（0.9 × 0.8 ≈ 72%），否则遮罩下显得空。
    mask_base = draw_icon(512, fill=0.9).convert("RGBA")
    inner = int(512 * 0.8)
    scaled = mask_base.resize((inner, inner), Image.Resampling.LANCZOS)
    maskable = Image.new("RGBA", (512, 512), "#faf6ef")
    maskable.alpha_composite(scaled, ((512 - inner) // 2, (512 - inner) // 2))
    maskable.convert("RGB").save(PUBLIC / "logo-maskable-512.png", "PNG", optimize=True)
    outputs["logo-maskable-512.png"] = PUBLIC / "logo-maskable-512.png"
    print(PUBLIC / "logo-maskable-512.png")

    # 启动图里的 logo（约 30% 宽，与主屏观感一致）
    base = draw_icon(512).convert("RGBA")

    # iOS 主屏启动图：各尺寸按设备像素匹配（index.html 用 media 属性分别声明）
    for width, height in (
        (1170, 2532), (1179, 2556), (1290, 2796), (1125, 2436),
        (1242, 2688), (828, 1792), (750, 1334),
        # 2024–2025 主流机型（ios-resolution.com 核对）：
        # 402×874@3 = 16 Pro / 17 / 17 Pro / 18 Pro；440×956@3 = 16 Pro Max / 17 Pro Max / 18 Pro Max；
        # 420×912@3 = iPhone Air；428×926@3 = 12/13 Pro Max、14 Plus
        (1206, 2622), (1320, 2868), (1260, 2736), (1284, 2778),
    ):
        startup = Image.new("RGB", (width, height), "#faf6ef")
        lw = int(width * 0.30)
        lh = lw
        mark = base.resize((lw, lh), Image.Resampling.LANCZOS).convert("RGB")
        startup.paste(mark, ((width - lw) // 2, int(height * 0.42) - lh // 2))
        name = f"startup-{width}x{height}.png"
        startup.save(PUBLIC / name, "PNG", optimize=True)
        outputs[name] = PUBLIC / name
        print(PUBLIC / name)

    favicon = PUBLIC / "favicon.ico"
    write_multisize_ico(draw_icon(256), favicon, [16, 32, 48, 64])
    outputs[favicon.name] = favicon
    print(favicon)

    manifest = {
        "name": "家里吃点啥 · 家庭点菜系统",
        "short_name": "家里吃点啥",
        "description": "一家人自己用的点菜系统，数据只存在自己的 NAS / 本机",
        "start_url": "/",
        "scope": "/",
        "display": "standalone",
        "orientation": "portrait-primary",
        "background_color": "#faf6ef",
        "theme_color": "#faf6ef",
        "lang": "zh-CN",
        "icons": [
            {
                "src": "/logo-192.png",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "any",
            },
            {
                "src": "/logo-512.png",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "any",
            },
            {
                "src": "/logo-maskable-512.png",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "maskable",
            },
        ],
    }
    for name in ("site.webmanifest", "manifest.json"):
        path = PUBLIC / name
        path.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        outputs[name] = path
        print(path)


if __name__ == "__main__":
    main()
