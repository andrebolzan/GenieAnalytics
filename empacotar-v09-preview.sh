#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT_DIR="${OUTPUT_DIR:-$(dirname -- "$ROOT")}"
PACKAGE_NAME="genieacs-analytics-v0.9.3-preview"
STAGE="$(mktemp -d)"
trap 'rm -rf -- "$STAGE"' EXIT
PACKAGE_DIR="$STAGE/$PACKAGE_NAME"
mkdir -p "$PACKAGE_DIR"
for path in AGENTS.md README.md Dockerfile backend frontend docs instalar-v09-preview.sh rollback-v09-preview.sh empacotar-v09-preview.sh; do
  cp -a "$ROOT/$path" "$PACKAGE_DIR/$path"
done
mkdir -p "$OUTPUT_DIR"
tar -czf "$OUTPUT_DIR/$PACKAGE_NAME.tar.gz" -C "$STAGE" "$PACKAGE_NAME"
sha256sum "$OUTPUT_DIR/$PACKAGE_NAME.tar.gz" > "$OUTPUT_DIR/$PACKAGE_NAME.tar.gz.sha256"
echo "Pacote: $OUTPUT_DIR/$PACKAGE_NAME.tar.gz"
echo "SHA256: $(cut -d' ' -f1 "$OUTPUT_DIR/$PACKAGE_NAME.tar.gz.sha256")"
