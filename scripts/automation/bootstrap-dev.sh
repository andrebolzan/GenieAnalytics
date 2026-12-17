#!/bin/bash
# bootstrap-dev.sh - Inicializa o ambiente de desenvolvimento
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

echo ">>> [Bootstrap] Instalando dependências do Backend..."
cd backend && npm install && cd ..

echo ">>> [Bootstrap] Instalando dependências do Frontend..."
cd frontend && npm install && cd ..

if [ ! -f .env ]; then
    echo ">>> [Bootstrap] Criando .env inicial a partir do example..."
    cp .env.example .env
fi

echo ">>> [Bootstrap] Concluído."
