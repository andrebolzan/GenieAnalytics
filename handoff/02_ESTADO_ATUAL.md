# 02 - Estado Atual (Snapshot v0.9.0-preview)

## ✅ Concluído e Validado
- **Estrutura Profissional:** Pastas `/deploy`, `/backend`, `/frontend` organizadas.
- **Identidade Visual:** Temas UniFi (GACS), NetBox Dark e GAOS Crypto implementados.
- **WiFi Analyzer:** Motor de normalização TR-181 e visualização em parábolas funcional.
- **Lifecycle:** Lógica de abandono baseada em `lastInform` corrigida e persistente.
- **Segurança:** Bloqueio de senhas fixas e obrigatoriedade de credenciais reais no `.env`.
- **Nginx:** Redirecionamento preservando a porta 8030 corrigido.

## 🚧 Em Andamento (Fase de Validação)
- **Instalação PROD:** Script `instalar-v0.9-prod.sh` criado, necessita de teste em ambiente Proxmox/Debian 13.
- **Screenshots:** Pasta `docs/screenshots/v0.9.0/` preparada com as capturas reais.

## ❌ Pendente (Roadmap v1.0)
- **KPIs Gerenciais:** Fleet Stability Index e Funil de Churn.
- **Timeline Unificada:** Correlação de eventos em um único gráfico cronológico.
- **Cache Redis:** Implementação pendente para ganho de performance.
- **Neighbors (TR-181):** Mapeamento de topologia LAN completa.
- **Normalização de Uptime:** Converter string para Integer no Postgres.
