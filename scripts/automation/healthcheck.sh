#!/bin/bash
# healthcheck.sh - Verifica se a API está respondendo
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

URL="http://localhost:3080/analytics/api/health"
echo ">>> [Healthcheck] Testando $URL..."

if curl -s -f "$URL" > /dev/null; then
    echo ">>> API está UP."
    exit 0
else
    echo ">>> API está DOWN."
    exit 1
fi
