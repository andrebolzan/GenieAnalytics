#!/bin/bash
# Instalador GenieACS Analytics v0.9.0-preview (PRODUÇÃO)

set -e

echo "--- Instalador PROD: GenieACS Analytics v0.9.0 ---"

# 1. Verificar .env
if [ ! -f .env ]; then
    echo "Erro: Arquivo .env não encontrado."
    echo "Por favor, copie o .env.example para .env e configure suas credenciais REAIS."
    echo "Exemplo: cp .env.example .env"
    exit 1
fi

# 2. Carregar variáveis para validação simples
source .env

if [[ -z "$MONGODB_URI" || -z "$POSTGRES_PASSWORD" || -z "$ANALYTICS_INITIAL_ADMIN_PASSWORD" ]]; then
    echo "Erro: MONGODB_URI, POSTGRES_PASSWORD e ANALYTICS_INITIAL_ADMIN_PASSWORD são obrigatórios no .env"
    exit 1
fi

if [ ${#ANALYTICS_INITIAL_ADMIN_PASSWORD} -lt 12 ]; then
    echo "Erro: ANALYTICS_INITIAL_ADMIN_PASSWORD deve ter pelo menos 12 caracteres."
    exit 1
fi

# 3. Subir via Compose de Produção
echo "Subindo infraestrutura de produção..."
docker compose -f docker-compose.prod.yml up -d --build

echo "--- Instalação em andamento ---"
echo "Aguarde os healthchecks terminarem."
echo "Pronto quando: curl -I http://localhost/analytics/api/health responder 200"
