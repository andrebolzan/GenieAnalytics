#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for app in frontend frontend-k2 ../../TESTEsFront/Atual/{A1,A2}; do
  [ -f "$app/package.json" ] || continue
  module=$(realpath --relative-to="$app" map-ui)
  (cd "$app" && npm install --prefer-offline --no-audit --no-fund --ignore-scripts --install-links "file:$module")
  cp map-ui/{CpeMap.tsx,map.css,br.json,DeviceActions.tsx,devices.css} "$app/node_modules/@genieanalytics/cpe-map/"
done
