# 14 - Mapa de Arquivos

## 📂 Organização do Repositório

### `/backend` (Motor API)
- `src/server.mjs`: Ponto de entrada, rotas e lógica principal.
- `src/history.mjs`: Motor de persistência PostgreSQL e Lifecycle.
- `src/auth.mjs`: Gestão de sessões e segurança.
- `src/control.mjs`: Lógica de migração e configurações de sistema.
- `vendor/`: Dependências locais críticas.
- `Dockerfile`: Receita de build Node 20.

### `/frontend` (Interface)
- `src/App.tsx`: Orquestrador de rotas e temas.
- `src/CpeWorkspace.tsx`: Componente central de diagnóstico da CPE.
- `src/v0.4-interface.css`: Tema GACS/UniFi.
- `src/v0.5-netbox.css`: Tema NetBox Dark.
- `Dockerfile`: Receita de build estático + Nginx.

### `/deploy` (Infraestrutura)
- `mongodb/init-mongo.js`: Fixtures para ambiente de desenvolvimento.
- `nginx/default.conf`: Configuração do Proxy reverso (correção de portas).

### `/handoff` (Este Pacote)
- Documentação técnica e operacional para a plataforma Duardo.

### Raiz
- `docker-compose.prod.yml`: Arquivo mestre de produção.
- `instalar-v0.9-prod.sh`: Script de automação para o Proxmox.
- `GEMINI.md`: Memória de decisões arquiteturais.
- `DEFEITOS.md`: Registro de bugs e correções.
