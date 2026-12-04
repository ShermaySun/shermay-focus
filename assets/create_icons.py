#!/usr/bin/env python3
"""Generate tray.png and icon.icns for Shermay Focus."""
import struct, zlib, os, math, subprocess

def make_png(w, h, pixels_rgba):
    def chunk(name, data):
        c = zlib.crc32(name + data) & 0xFFFFFFFF
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', c)
    raw = b''
    for y in range(h):
        raw += b'\x00'
        for x in range(w):
            raw += bytes(pixels_rgba[y*w+x])
    compressed = zlib.compress(raw, 9)
    return (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', compressed)
            + chunk(b'IEND', b''))

def circle_icon(size, r, g, b, letter='S'):
    px = []
    cx = cy = size / 2
    rad = size / 2 - 1
    for y in range(size):
        for x in range(size):
            d = math.sqrt((x-cx)**2 + (y-cy)**2)
            if d < rad - 1:
                px.append((r, g, b, 255))
            elif d < rad:
                a = int(255 * (rad - d))
                px.append((r, g, b, a))
            else:
                px.append((0, 0, 0, 0))
    return px

def tray_icon(size=22):
    """Monochrome black circle for template image."""
    px = []
    cx = cy = size / 2
    rad = size / 2 - 2
    for y in range(size):
        for x in range(size):
            d = math.sqrt((x-cx)**2 + (y-cy)**2)
            if d < rad - 1:
                px.append((0, 0, 0, 255))
            elif d < rad:
                a = int(255 * (rad - d))
                px.append((0, 0, 0, a))
            else:
                px.append((0, 0, 0, 0))
    return px

base = os.path.dirname(os.path.abspath(__file__))

# tray.png — 22×22 monochrome black (template image)
tray_px = tray_icon(22)
with open(os.path.join(base, 'tray.png'), 'wb') as f:
    f.write(make_png(22, 22, tray_px))
print('✓ tray.png')

# icon.png — 512×512 purple
icon_px = circle_icon(512, 91, 78, 140)  # #5B4E8C
with open(os.path.join(base, 'icon.png'), 'wb') as f:
    f.write(make_png(512, 512, icon_px))
print('✓ icon.png')

# icon@2x.png — 1024×1024
icon2x = circle_icon(1024, 91, 78, 140)
with open(os.path.join(base, 'icon@2x.png'), 'wb') as f:
    f.write(make_png(1024, 1024, icon2x))
print('✓ icon@2x.png')

# Build iconset for icns
iconset = os.path.join(base, 'icon.iconset')
os.makedirs(iconset, exist_ok=True)
sizes = [16,32,64,128,256,512]
for s in sizes:
    px = circle_icon(s, 91, 78, 140)
    with open(os.path.join(iconset, f'icon_{s}x{s}.png'), 'wb') as f:
        f.write(make_png(s, s, px))
    px2 = circle_icon(s*2, 91, 78, 140)
    with open(os.path.join(iconset, f'icon_{s}x{s}@2x.png'), 'wb') as f:
        f.write(make_png(s*2, s*2, px2))
    print(f'  icon_{s}x{s} done')

result = subprocess.run(['iconutil', '-c', 'icns', iconset, '-o', os.path.join(base, 'icon.icns')], capture_output=True, text=True)
if result.returncode == 0:
    print('✓ icon.icns')
else:
    print('✗ iconutil error:', result.stderr)

import shutil
shutil.rmtree(iconset)
print('Done.')
