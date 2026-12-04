#!/bin/bash
# 双击运行：用管理员权限把最新构建装进系统「应用程序」
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/dist/mac/Shermay Focus.app"
DST="/Applications/Shermay Focus.app"

if [ ! -d "$SRC" ]; then
  echo "请先在本项目运行: npm run build:dir"
  read -r -p "按回车退出…"
  exit 1
fi

osascript -e 'tell application "Shermay Focus" to quit' 2>/dev/null || true
pkill -x "Shermay Focus" 2>/dev/null || true
sleep 1

echo "需要输入本机登录密码，以替换 $DST"
sudo rm -rf "$DST"
sudo ditto "$SRC" "$DST"
sudo touch "$DST"
sudo /usr/bin/xattr -cr "$DST" 2>/dev/null || true
touch "$DST"
killall Dock 2>/dev/null || true

echo ""
echo "✓ 已安装最新版到: $DST"
echo "  图标与程序均已更新。"
read -r -p "按回车关闭…"
