#!/bin/bash
# test-dev.sh - Executa testes básicos de integridade
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

echo ">>> [Test] Verificando sintaxe do Backend..."
node --check backend/src/server.mjs
node --check backend/src/history.mjs

echo ">>> [Test] Verificando tipagem do Frontend..."
cd frontend && npm run lint && cd ..

echo ">>> [Test] Todos os checks de sintaxe passaram."
