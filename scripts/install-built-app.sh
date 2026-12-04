#!/bin/sh
# 将本次 npm run build:dir 的产物安装到「应用程序」。
# 用法：先在终端 cd 到项目根目录，执行：
#   chmod +x scripts/install-built-app.sh && ./scripts/install-built-app.sh

set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_SRC="$ROOT/dist/mac/Shermay Focus.app"
APP_DST_SYSTEM="/Applications/Shermay Focus.app"
APP_DST_USER="$HOME/Applications/Shermay Focus.app"

if [ ! -d "$APP_SRC" ]; then
  echo "找不到构建产物，请先运行: cd \"$ROOT\" && npm run build:dir"
  exit 1
fi

echo "正在退出 Shermay Focus（若正在运行）…"
osascript -e 'tell application "Shermay Focus" to quit' 2>/dev/null || true
pkill -x "Shermay Focus" 2>/dev/null || true
sleep 2

install_one() {
  dst="$1"
  mkdir -p "$(dirname "$dst")"
  echo "正在替换 $dst …"
  rm -rf "$dst"
  ditto "$APP_SRC" "$dst"
  touch "$dst"
}

install_one "$APP_DST_USER"
echo "✓ 已安装到: $APP_DST_USER"

if rm -rf "$APP_DST_SYSTEM" 2>/dev/null && ditto "$APP_SRC" "$APP_DST_SYSTEM" 2>/dev/null; then
  touch "$APP_DST_SYSTEM"
  echo "✓ 已安装到: $APP_DST_SYSTEM"
else
  echo "⚠ 无法写入系统「应用程序」文件夹（需本机管理员权限）。"
  echo "  可在终端执行（会提示输入密码）："
  echo "  sudo rm -rf \"$APP_DST_SYSTEM\" && sudo ditto \"$APP_SRC\" \"$APP_DST_SYSTEM\""
fi

echo "完成。请打开 ~/Applications 或 应用程序 里的 Shermay Focus。"
