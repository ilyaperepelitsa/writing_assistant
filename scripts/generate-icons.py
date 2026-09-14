#!/usr/bin/env python3
from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
TAURI_ICONS = ROOT / "apps" / "desktop" / "src-tauri" / "icons"
WEB_APP = ROOT / "apps" / "web" / "app"
EXPECTED_ICONS = {
    TAURI_ICONS / "32x32.png": (32, 32),
    TAURI_ICONS / "128x128.png": (128, 128),
    TAURI_ICONS / "128x128@2x.png": (256, 256),
    TAURI_ICONS / "icon.ico": (256, 256),
    WEB_APP / "icon.png": (512, 512),
    WEB_APP / "apple-icon.png": (512, 512),
}


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
        "/usr/share/fonts/truetype/liberation2/LiberationSerif-Bold.ttf",
    ):
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def make_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    scale = size / 256

    def box(values: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
        return tuple(round(v * scale) for v in values)  # type: ignore[return-value]

    radius = round(46 * scale)
    draw.rounded_rectangle(box((10, 10, 246, 246)), radius=radius, fill="#111513")
    draw.rounded_rectangle(
        box((16, 16, 240, 240)),
        radius=round(38 * scale),
        outline="#efe9dc",
        width=max(2, round(4 * scale)),
    )

    shadow_offset = round(8 * scale)
    draw.rounded_rectangle(
        box((58 + shadow_offset, 35 + shadow_offset, 202 + shadow_offset, 218 + shadow_offset)),
        radius=round(18 * scale),
        fill=(0, 0, 0, 70),
    )
    draw.rounded_rectangle(
        box((52, 30, 202, 216)),
        radius=round(18 * scale),
        fill="#fffaf0",
        outline="#191813",
        width=max(2, round(4 * scale)),
    )
    draw.polygon(
        [
            (round(166 * scale), round(31 * scale)),
            (round(202 * scale), round(66 * scale)),
            (round(202 * scale), round(31 * scale)),
        ],
        fill="#e6decb",
    )

    # ColorBrewer-inspired diverging bands: problem, pivot, resolution.
    for values, color in (
        ((74, 70, 176, 84), "#d73027"),
        ((74, 101, 166, 115), "#fee090"),
        ((74, 132, 184, 146), "#91bfdb"),
    ):
        draw.rounded_rectangle(box(values), radius=round(5 * scale), fill=color)
    for y in (170, 190):
        draw.line(box((76, y, 150, y)), fill="#6e6659", width=max(1, round(4 * scale)))

    draw.polygon(
        [
            (round(154 * scale), round(160 * scale)),
            (round(222 * scale), round(202 * scale)),
            (round(177 * scale), round(232 * scale)),
        ],
        fill="#e5b45e",
        outline="#191813",
    )
    draw.line(box((168, 174, 209, 199)), fill="#fffaf0", width=max(2, round(7 * scale)))
    draw.polygon(
        [
            (round(154 * scale), round(160 * scale)),
            (round(169 * scale), round(185 * scale)),
            (round(145 * scale), round(190 * scale)),
        ],
        fill="#83a4ff",
        outline="#191813",
    )

    font = load_font(round(42 * scale))
    draw.text((round(72 * scale), round(155 * scale)), "WA", fill="#191813", font=font)
    return img


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="verify generated icon files")
    args = parser.parse_args()

    if args.check:
        for path, size in EXPECTED_ICONS.items():
            if not path.exists():
                raise SystemExit(f"missing icon: {path}")
            with Image.open(path) as img:
                if img.size != size:
                    raise SystemExit(f"{path} has size {img.size}, expected {size}")
        print("desktop and web icons verified")
        return

    TAURI_ICONS.mkdir(parents=True, exist_ok=True)
    WEB_APP.mkdir(parents=True, exist_ok=True)
    icon_256 = make_icon(256)
    icon_512 = make_icon(512)
    make_icon(32).save(TAURI_ICONS / "32x32.png")
    make_icon(128).save(TAURI_ICONS / "128x128.png")
    icon_256.save(TAURI_ICONS / "128x128@2x.png")
    icon_256.save(TAURI_ICONS / "icon.ico", sizes=[(32, 32), (128, 128), (256, 256)])
    icon_512.save(WEB_APP / "icon.png")
    icon_512.save(WEB_APP / "apple-icon.png")
    print("generated desktop and web icons")


if __name__ == "__main__":
    main()
