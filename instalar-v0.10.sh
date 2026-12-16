#!/bin/bash
# Instalador GenieACS Analytics v0.10.0-preview (Docker Compose)

set -e

echo "--- Iniciando Instalação: GenieACS Analytics v0.10.0 ---"

# 1. Verificar dependências
if ! command -v docker &> /dev/null; then
    echo "Erro: Docker não encontrado. Instale o Docker antes de continuar."
    exit 1
fi

if ! docker compose version &> /dev/null; then
    echo "Erro: Docker Compose não encontrado."
    exit 1
fi

# 2. Configurar ambiente
if [ ! -f .env ]; then
    echo "Gerando arquivo .env padrão..."
    cat <<EOF > .env
APP_MODE=production
PORT=3080
HOST=0.0.0.0
TLS_ENABLED=false
COOKIE_SECURE=false
SERVE_FRONTEND=false
ANALYTICS_CONFIG_KEY=$(openssl rand -hex 32)
ANALYTICS_AUTH_PASSWORD=admin
MONGODB_URI=mongodb://analytics_ro:local_read_only@mongo:27017/genieacs?authSource=genieacs
ANALYTICS_HISTORY_URL=postgres://analytics_history:local_history_only@history-db:5432/genieanalytics_history
EOF
fi

# 3. Subir containers
echo "Subindo containers via Docker Compose..."
docker compose up -d --build

echo "--- Instalação Concluída ---"
echo "Acesse: http://localhost:8030"
