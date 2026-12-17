# 04 - Backlog Priorizado

## 🔴 Prioridade P0 (Bloqueio / Segurança)
- **GA-001:** Validar instalação em Proxmox/Debian 13. O script `instalar-v0.9-prod.sh` foi validado logicamente, mas precisa de teste de "fumaça" no ambiente LXC final.
- **GA-002:** Revisar ACL de Mapa por contrato. Garantir que um usuário comum só veja CPEs vinculadas ao seu escopo de permissão.

## 🟠 Prioridade P1 (Essencial / Falta)
- **GA-003:** Normalização de Uptime. O valor atual é coletado como string. Deve ser convertido para segundos (Integer) no PostgreSQL para permitir KPIs de estabilidade.
- **GA-004:** Fleet Stability Index. Desenvolver query agregada no Postgres para mostrar % do parque com uptime > 24h.
- **GA-005:** Funil de Churn. Criar endpoint para contagem de dispositivos em estado "abandonado" (>7 dias offline).

## 🟡 Prioridade P2 (Melhoria Funcional)
- **GA-006:** Timeline Unificada. Combinar histórico de logs, mudanças de rádio e reboots em uma única visualização cronológica no frontend.
- **GA-007:** WiFi Score. Criar algoritmo que atribua nota de 0 a 100 para a qualidade do sinal baseando-se no site survey coletado.
- **GA-008:** Integração Redis. Implementar cache para os dashboards globais de gerência.

## 🔵 Prioridade P3 (Refinamento Visual)
- **GA-009:** Skeleton Screens. Implementar carregamento suave para a lista de CPEs e gráficos.
- **GA-010:** OUI Database. Integrar base de fabricantes para exibir ícones corretos na guia de dispositivos LAN.
