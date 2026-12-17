# 01 - Arquitetura Real

## 🏗️ Topologia de Dados
O sistema opera em uma arquitetura **Dual-DB** para otimizar performance e isolar dados de monitoramento de dados de controle.

1. **Operacional (GenieACS / MongoDB):**
   - Acesso **SOMENTE LEITURA**.
   - Origem dos dispositivos, tarefas e falhas atuais.
2. **Histórico e Controle (Analytics / PostgreSQL):**
   - Armazena telemetria de CPU (30 dias).
   - Armazena eventos de Ciclo de Vida (Criação, Abandono, Retorno).
   - Armazena logs de login PPPoE e Site Survey WiFi (7 dias).

## 🛠️ Stack Técnica
- **Backend:** Node.js 20+ com Fastify.
- **Frontend:** React 19 + Vite + TypeScript.
- **Proxy/Web:** Nginx (dentro do Docker).
- **Visualização:** Apache ECharts.

## 📦 Estrutura de Containers (Docker)
- `frontend`: Serve os arquivos estáticos e atua como proxy para a API.
- `analytics`: O motor Node.js (Backend).
- `history-db`: Banco PostgreSQL persistente.
- `mongo`: (Apenas em DEV) Simula o banco do GenieACS.

## 🔄 Fluxo do Coletor
O backend executa um loop a cada **50 minutos** (configurável) que:
1. Varre o MongoDB.
2. Identifica mudanças de estado.
3. Registra snapshots e eventos no PostgreSQL.
4. Purga dados antigos (retentção de 7/30/90 dias).
