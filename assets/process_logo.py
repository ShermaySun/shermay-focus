#!/usr/bin/env python3
"""Remove solid background from logo PNG and build macOS icon assets."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys

import colorsys

from PIL import Image, ImageEnhance

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, 'logo-source.png')
if len(sys.argv) > 1:
    SRC = os.path.abspath(sys.argv[1])


def remove_light_background(im: Image.Image) -> Image.Image:
    im = im.convert('RGBA')
    px = im.load()
    w, h = im.size
    # Flood-fill from corners: treat near-white / light grey as background
    def is_bg(r, g, b, a):
        if a < 8:
            return True
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        # 白底 / 浅灰底（生成图）或纯黑底（用户原图）
        if lum < 22 and max(r, g, b) < 28:
            return True
        return lum > 238 and abs(r - g) < 18 and abs(g - b) < 18

    visited = [[False] * w for _ in range(h)]
    stack = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    for x, y in stack:
        if visited[y][x]:
            continue
        r, g, b, a = px[x, y]
        if not is_bg(r, g, b, a):
            continue
        flood = [(x, y)]
        visited[y][x] = True
        while flood:
            cx, cy = flood.pop()
            px[cx, cy] = (r, g, b, 0)
            for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                    nr, ng, nb, na = px[nx, ny]
                    if is_bg(nr, ng, nb, na):
                        visited[ny][nx] = True
                        flood.append((nx, ny))
    return im


def enhance_logo_colors(im: Image.Image) -> Image.Image:
    """加深、提高饱和度，避免在浅色背景下几乎看不见。"""
    im = im.convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 12:
                continue
            hf, sf, vf = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            # 灰紫描边 → 偏品牌紫
            if sf < 0.22:
                hf = 0.78
                sf = 0.42
            sf = min(1.0, sf * 1.55)
            vf = max(0.28, min(0.92, vf * 0.68))
            nr, ng, nb = colorsys.hsv_to_rgb(hf, sf, vf)
            px[x, y] = (int(nr * 255), int(ng * 255), int(nb * 255), a)
    rgb = Image.merge('RGB', im.split()[:3])
    rgb = ImageEnhance.Color(rgb).enhance(1.18)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.12)
    r, g, b = rgb.split()
    return Image.merge('RGBA', (r, g, b, im.split()[3]))


def trim_transparent(im: Image.Image, pad: int = 48) -> Image.Image:
    bbox = im.getbbox()
    if not bbox:
        return im
    cropped = im.crop(bbox)
    side = max(cropped.size)
    out = Image.new('RGBA', (side + pad * 2, side + pad * 2), (0, 0, 0, 0))
    ox = (out.width - cropped.width) // 2
    oy = (out.height - cropped.height) // 2
    out.paste(cropped, (ox, oy), cropped)
    return out


def fit_square(im: Image.Image, size: int) -> Image.Image:
    return im.resize((size, size), Image.Resampling.LANCZOS)


def make_tray(im: Image.Image, size: int = 22) -> Image.Image:
    """Monochrome template icon for menu bar."""
    small = fit_square(im, size * 4)
    grey = small.convert('L')
    alpha = small.split()[3]
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    scaled_g = grey.resize((size, size), Image.Resampling.LANCZOS)
    scaled_a = alpha.resize((size, size), Image.Resampling.LANCZOS)
    px = []
    for y in range(size):
        for x in range(size):
            a = scaled_a.getpixel((x, y))
            v = scaled_g.getpixel((x, y))
            if a < 20:
                px.append((0, 0, 0, 0))
            else:
                # template: black shape, alpha from logo
                px.append((0, 0, 0, min(255, int(a * (v / 255.0)))))
    out.putdata(px)
    return out


def save_iconset_png(im: Image.Image, path: str) -> None:
    """iconutil 对部分 RGBA 敏感；较大尺寸用 RGB+透明边保留观感。"""
    if im.mode != 'RGBA':
        im = im.convert('RGBA')
    w, h = im.size
    if w >= 64:
        bg = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        bg.paste(im, (0, 0), im)
        bg.convert('RGB').save(path)
    else:
        im.save(path)


def build_icns(master: Image.Image) -> None:
    iconset = os.path.join(BASE, 'icon.iconset')
    if os.path.isdir(iconset):
        shutil.rmtree(iconset)
    os.makedirs(iconset, exist_ok=True)
    pairs = [
        ('icon_16x16.png', 16),
        ('icon_16x16@2x.png', 32),
        ('icon_32x32.png', 32),
        ('icon_32x32@2x.png', 64),
        ('icon_128x128.png', 128),
        ('icon_128x128@2x.png', 256),
        ('icon_256x256.png', 256),
        ('icon_256x256@2x.png', 512),
        ('icon_512x512.png', 512),
    ]
    for name, s in pairs:
        save_iconset_png(fit_square(master, s), os.path.join(iconset, name))
    icns_path = os.path.join(BASE, 'icon.icns')
    result = subprocess.run(
        ['iconutil', '-c', 'icns', iconset, '-o', icns_path],
        capture_output=True,
        text=True,
    )
    shutil.rmtree(iconset, ignore_errors=True)
    if result.returncode != 0:
        print('⚠ iconutil 未成功，打包时将使用 icon.png 自动生成 icns')
        print('  ', (result.stderr or '').strip())
        return
    print(f'✓ {icns_path}')


def main() -> None:
    if not os.path.isfile(SRC):
        raise SystemExit(f'Missing source image: {SRC}')
    raw = Image.open(SRC)
    logo = trim_transparent(enhance_logo_colors(remove_light_background(raw)))
    master = fit_square(logo, 1024)
    master.save(os.path.join(BASE, 'icon@2x.png'))
    fit_square(logo, 512).save(os.path.join(BASE, 'icon.png'))
    fit_square(logo, 512).save(os.path.join(BASE, 'logo-transparent.png'))
    make_tray(logo, 22).save(os.path.join(BASE, 'tray.png'))
    build_icns(master)
    print('✓ icon.png, icon@2x.png, tray.png')


if __name__ == '__main__':
    main()
