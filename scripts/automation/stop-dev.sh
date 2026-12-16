#!/bin/bash
# stop-dev.sh - Derruba os containers
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

echo ">>> [Stop] Derrubando containers..."
docker compose -f docker-compose.prod.yml down
