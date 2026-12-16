#!/bin/bash
# start-dev.sh - Sobe os containers
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

echo ">>> [Start] Subindo infraestrutura..."
docker compose -f docker-compose.prod.yml up -d
