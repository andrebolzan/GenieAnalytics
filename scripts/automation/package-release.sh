#!/bin/bash
# package-release.sh - Gera o pacote .tar.gz para release
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

VERSION=$(grep -oP '"version": "\K[^"]+' backend/package.json)
PACKAGE_NAME="genieacs-analytics-v$VERSION.tar.gz"

echo ">>> [Package] Gerando release v$VERSION..."
tar -czf "../$PACKAGE_NAME" . --exclude=".git" --exclude="node_modules" --exclude="*.tar.gz"

echo ">>> [Package] Artefato criado: $PACKAGE_NAME"
sha256sum "../$PACKAGE_NAME" > "../$PACKAGE_NAME.sha256"
