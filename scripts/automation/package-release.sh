#!/bin/bash
# package-release.sh - Gera o pacote .tar.gz para release
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

VERSION=$(node -p 'require("./backend/package.json").version')
[[ $VERSION =~ ^[0-9][0-9A-Za-z.+-]*$ ]] || exit 1
PACKAGE_NAME="genieacs-analytics-v$VERSION.tar.gz"
stage=$(mktemp -d ../.package.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
archive="$stage/$PACKAGE_NAME"

tar -czf "$archive" --ignore-case \
    --exclude='.git' --exclude='node_modules' --exclude='dist' --exclude='build' \
    --exclude='.env*' --exclude='*.key' --exclude='*.pem' \
    --exclude='*.tar.gz' --exclude='*.sha256' --exclude='*.zip' .

gzip -t "$archive"
tar -tzf "$archive" | awk '
    tolower($0) ~ /(^|\/)(\.env[^/]*|[^/]*\.(key|pem|tar\.gz|sha256|zip)|\.git|node_modules|dist|build)(\/|$)/ { unsafe=1 }
    $0 == "./backend/package.json" { manifest=1 }
    END { if (unsafe || !manifest) exit 1 }
' || { echo "Conteúdo do pacote inválido" >&2; exit 1; }

(cd "$stage" && sha256sum "$PACKAGE_NAME" > "$PACKAGE_NAME.sha256")
mv -f -- "$archive" "$archive.sha256" ../
echo ">>> [Package] Artefato validado: $PACKAGE_NAME"
