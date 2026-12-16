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
