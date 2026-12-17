#!/bin/bash
# build-dev.sh - Build das imagens Docker
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

echo ">>> [Build] Iniciando build das imagens via Compose (Produção)..."
docker compose -f docker-compose.prod.yml build
