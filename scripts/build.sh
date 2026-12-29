#!/bin/sh
# Packs the extension folder into dist/ for the Chrome Web Store.
set -e
cd "$(dirname "$0")/.."
version=$(node -p 'require("./extension/manifest.json").version')
out="$PWD/dist/profile-label-$version.zip"
mkdir -p dist
rm -f "$out"
cd extension
zip -X -q -r "$out" . -x '.*' -x '*/.*'
echo "Created dist/profile-label-$version.zip"
