#!/bin/sh
# 从 assets/icon.png 生成 macOS icon.icns（electron-builder 与 Finder 均依赖）
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ASSETS="$ROOT/assets"
SRC="$ASSETS/icon@2x.png"
[ -f "$SRC" ] || SRC="$ASSETS/icon.png"
ICONSET="$ASSETS/icon.iconset"
ICNS="$ASSETS/icon.icns"

if [ ! -f "$SRC" ]; then
  echo "缺少 $ASSETS/icon.png，请先运行: python3 assets/process_logo.py"
  exit 1
fi

rm -rf "$ICONSET"
mkdir -p "$ICONSET"

for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$SRC" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  dbl=$((size * 2))
  sips -z "$dbl" "$dbl" "$SRC" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done

iconutil -c icns "$ICONSET" -o "$ICNS"
rm -rf "$ICONSET"
echo "✓ $ICNS"
