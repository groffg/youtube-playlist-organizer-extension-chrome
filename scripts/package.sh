#!/usr/bin/env bash
# Builds ../<name>-<version>.zip (or $1) from an explicit list of runtime files.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(jq -r .version manifest.json)
out="${1:-../youtube-playlist-organizer-extension-chrome-$version.zip}"
rm -f "$out"
zip -q "$out" manifest.json logic.js i18n.js content.js _locales/*/messages.json icon16.png icon48.png icon128.png
unzip -l "$out"
