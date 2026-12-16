# 07 - Ambiente e Dependências

## 🖥️ Requisitos do Servidor (Produção)
- **SO:** Debian 12/13 (Bookworm/Trixie).
- **Recursos:** Mínimo 2 vCPU, 4GB RAM (Recomendado 4 vCPU, 8GB para >5k CPEs).
- **Storage:** 20GB (Aumenta conforme retenção de histórico).
- **Docker:** Engine 24.0.0+.
- **Docker Compose:** V2.20.0+.

## 📦 Dependências de Software

### Backend (Node.js 20+)
- `fastify`: Framework web de alta performance.
- `mongodb`: Driver para acesso ao GenieACS.
- `postgres`: Cliente SQL para histórico.
- `crypto`: (Nativo) Para criptografia de URIs de conexão.

### Frontend (React 19)
- `vite`: Build tool e dev server.
- `echarts`: Motor de gráficos.
- `lucide-react`: Biblioteca de ícones.

## 🔗 Dependências Externas
- **GenieACS:** Instalação existente operando na mesma rede ou via VPN.
- **ViaCEP:** Acesso via HTTP para geolocalização por CEP (opcional, fallback manual disponível).
- **NTP:** Relógio sincronizado é vital para a integridade dos gráficos de CPU.

## 📂 Estrutura de Portas
- **80/443:** Acesso público/gerência (Nginx Frontend).
- **3080:** Comunicação interna Backend (não deve ser exposta publicamente).
- **5432:** PostgreSQL (pode ser exposta apenas para a rede de gerência para backups).
- **27017:** MongoDB (conectar via rede isolada).

## Automação DEV

Execute da raiz. Cada pacote tem seu próprio manifesto e lockfile.

- Dependências locais — `npm --prefix backend ci && npm --prefix frontend ci`
- Compilação do frontend — `npm --prefix frontend run build`
- Sintaxe do servidor e lint do frontend — `node --check backend/src/server.mjs && npm --prefix frontend run lint`
- Com a aplicação ativa — `bash scripts/automation/healthcheck.sh` consulta `http://localhost:3080/analytics/api/health` pelo proxy local.

Em `scripts/automation/`, os scripts `build-dev.sh`, `start-dev.sh` e `stop-dev.sh` usam apenas `docker-compose.yml`. O script `package-release.sh` usa Node.js, GNU tar, gzip, awk e sha256sum. Exclui arquivos .env*, chaves .key e .pem, dependências e saídas dist/build. Valida o pacote antes de gravar o tar.gz e seu SHA-256 no diretório pai.

Para testar a automação com dados fictícios e sem Docker, execute `bash scripts/automation/test-ops.sh`.
