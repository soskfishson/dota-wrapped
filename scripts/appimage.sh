#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
base=https://github.com/AppImage
curl -fsSL --max-time 120 "$base/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage" -o "$tmp/tool"
curl -fsSL --max-time 120 "$base/type2-runtime/releases/download/continuous/runtime-x86_64" -o "$tmp/runtime"
echo "e8c1169c4af66c3184d7ee110713d4be04befe671fa358e2c1591ee840553b03  $tmp/tool" | sha256sum -c
echo "617aa77314d57c8b8e4fae9c3f0b35af7b30d5529cb69e98f64f92510ed98a46  $tmp/runtime" | sha256sum -c
chmod +x "$tmp/tool"
app="$tmp/DotaWrapped.AppDir"
mkdir "$app"
cp releases/dota-wrapped "$app/AppRun"
cp apps/site/crystal.svg "$app/wrapped.svg"
magick -background none apps/site/crystal.svg -resize 256x256 -gravity center -extent 256x256 "$app/wrapped.png"
cp apps/site/public/licenses.txt "$app/"
cat > "$app/wrapped.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Dota Wrapped Exporter
Exec=AppRun
Icon=wrapped
Categories=Utility;
Terminal=false
DESKTOP
ARCH=x86_64 "$tmp/tool" --appimage-extract-and-run --runtime-file "$tmp/runtime" "$app" releases/DotaWrapped-x86_64.AppImage
