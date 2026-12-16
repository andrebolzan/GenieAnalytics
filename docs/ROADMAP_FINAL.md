# Roadmap Final — GenieACS Analytics
**Versão Consolidada:** 16/12/2026  
**Status Atual:** `v0.10.0-preview` validada no Compose local; ACS real e deploy remoto pendentes

**Revisão concluída:** v0.10.0-preview separa frontend e API no Compose local; build e smoke passaram. Commit/tag local: `e290cd2` / `v0.10.0-preview`.

## 1. Visão Geral
Este roadmap consolida as metas das versões v0.6 a v0.9, integrando a experiência visual do GACS-Dashboard com a robustez do GenieACS Analytics. O foco mudou de simples inventário para análise de ambiente e ciclo de vida da CPE.

## 2. Metas Concluídas (v0.7 - v0.8)
- [x] **Arquitetura Dual-DB:** PostgreSQL para dados de controle e MongoDB Read-Only para GenieACS.
- [x] **Interface Multi-Tema:** Suporte a temas Atual, NetBox e GACS-Inspired.
- [x] **Telemetria Básica:** Gráficos de CPU (persistidos no PostgreSQL) com retenção de 30 dias.
- [x] **Geolocalização:** Integração com ViaCEP e cadastro manual de coordenadas.
- [x] **Segurança:** Implementação de ACLs específicas para o Mapa e rotas administrativas.

## 3. v0.9.1-preview concluída: estabilização e fluxos CPE
- [x] **Ciclo de Vida (Lifecycle):** Implementar detecção automática de Abandono (>7 dias offline) e Retorno.
- [x] **Histórico de Identidade:** Registro persistente de mudanças de MAC e Login (PPPoE/Identificador).
- [x] **Diff de Configuração:** Snapshot de parâmetros com janela padrão de 7 dias e filtro conservador de dados sensíveis/voláteis; DNS permanece conforme a decisão do `AGENTS.md`.
- [x] **Guia Clientes:** Lista clientes LAN e Wi-Fi observados, com busca, filtros, MAC/IP/hostname e ícone genérico. Base OUI local e atribuição provável do fabricante continuam pendentes.
- [x] **Análise de Canais WiFi (WiFi Analyzer Style):**
  - Histórico de canal da própria CPE (2.4GHz e 5GHz).
  - Coleta e histórico de redes vizinhas (Site Survey) por canal.
  - Gráfico visual estilo "WiFi Analyzer" com parábolas de sinal e largura de banda.

## 4. Roadmap Futuro (v1.0 e Além)
- [ ] **Integração Redis:** Implementação de cache de sessão e dados frequentes para performance.
- [ ] **Descoberta de Vizinhos (Neighbors):** Mapeamento via TR-181 (LLDP, AssociatedDevices).
- [ ] **Instalador via Git:** Script de deployment automatizado para ambientes de produção.

## 5. KPIs e análises

O sistema atual foca em inventário e diagnóstico básico. Para atender às necessidades de negócio, faltam os seguintes indicadores:

### Visão Gerencial ("Ver Tudo")
*   **KPI de Estabilidade Global:** Distribuição de Uptime médio do parque. Identificar se há um fabricante/modelo reiniciando mais que o normal.
*   **Status de Ciclo de Vida (Dashboard):** Implementado em v0.9.3 com cards de acompanhadas, online, novas (24h), abandonadas, retornadas (7d) e arquivadas. Falta homologar contra a base real.
*   **Fragmentação de Firmware:** Índice de conformidade (quantas CPEs estão na versão de firmware recomendada pelo provedor).
*   **Qualidade de Sinal WiFi Global:** Média de RSSI dos clientes conectados em todo o parque.

### Visão Analista de Suporte ("Diagnóstico Individual")
*   **WiFi Score (Interferência):** Indicador de 0-100 da saúde do rádio baseado na densidade de vizinhos (WiFi Analyzer) e sinal.
*   **Histórico de Reboots (7 dias):** Quantidade de reinicializações e o motivo (se reportado), visualizado em timeline.
*   **Consumo de WAN/LAN:** Histórico de tráfego (TX/RX) se os contadores estiverem ativos na coleta.
*   **Timeline de Eventos da CPE:** Junção de log de Login + Mudança de Canal + Queda de conexão em uma única linha do tempo de diagnóstico.

## 6. Pendências críticas
1. **Migração:** Exercitada em banco PostgreSQL descartável com URI sintética e persistência criptografada. Repetir com backup/autorização antes de migrar dados reais no ACS.
2. **Privacidade:** Revisar a regra de "um contrato = uma residência" no mapa com a política real de contratos antes de habilitar mapa a perfis básicos.
3. **Escalabilidade:** Testar o coletor de 50 minutos em um parque de CPEs real (>1000 dispositivos).
4. **KPIs de Negócio:** Implementar agregação de dados para os indicadores gerenciais acima.

---
*Este documento substitui as versões anteriores e serve como fonte única de verdade para os próximos passos do projeto.*


## 7. Verificação local da prévia v0.9.1

Build integrada TypeScript/Vite e dependências de produção passaram sem vulnerabilidades conhecidas; health HTTP 200 com Mongo/PostgreSQL conectados. Smoke autenticado confirmou `admin/admin` apenas em development, APIs de detalhe/configuração/diagnóstico/histórico/clientes/WiFi, deep links de guia, clique do donut de fabricante, Tasks como página e voltar do browser. Screenshots sintéticos desktop/mobile estão em `artifacts/workflow-reset/`. Commit/tag ficam no Git local, sem push ou pacote tar novo conforme a orientação desta etapa. Redis, OUI atualizado, ACS real e carga real continuam pendentes.


## 8. Próxima entrega agrupada: relatórios v0.9.2-preview

Foi implementado no código local um construtor read-only sobre as coleções permitidas de CPEs, Tasks, Faults e Virtual Parameters. Inclui seleção de campos, filtros limitados, ordenação, agrupamento, preview com teto de 1.000 entradas, CSV protegido contra fórmulas e relatórios salvos por usuário no PostgreSQL. Build integrada e smoke API/UI passaram. Próximo commit/tag local registra esta revisão, sem pacote tar/push.


**Resultado em v0.9.2:** a imagem então usada `genieacs-analytics:v0.9.2-preview` e o navegador usavam o construtor de relatórios; health Mongo/Postgres e login development funcionavam. Redis e separação física frontend/API eram backlog naquele checkpoint.


## 9. Resumo de ciclo de vida v0.9.3-preview

A regra de abandono agora usa `last_inform` e gera somente um evento até retorno; arquivamento considera ausência confirmada do inventário por mais de 30 dias. Dashboard usa contagens PostgreSQL e não mistura métricas do host. Caso sintético confirmou thresholds/idempotência e foi removido. A base operacional real não foi acessada: SSH expirou e o workspace não tinha dump.


Na v0.9.3, Redis e separação física API/frontend ainda estavam no backlog. A tag local `v0.9.3-preview` existe em `f0ffdd1`; sem publicação, pacote ou instalação ACS.

## 10. Separação de serviços v0.10.0-preview — validada localmente

- [x] API Fastify e frontend estático passam a ter Dockerfiles e imagens independentes.
- Nginx fornece a mesma origem `/analytics/` e encaminha `/analytics/api/` à API privada da rede Compose; os cookies de sessão continuam no mesmo host.
- As portas locais `3080` e `8030` permanecem em loopback e apontam para o frontend. A porta da API não é publicada no host.
- Redis segue pendente porque a fixture local não permite provar ganho; medir com volume representativo antes da integração.
- [x] Build, health, login/cookie, rota administrativa e carregamento React passaram após a troca integrada.
- Deploy com TLS/instalador de produção ainda precisa homologação antes de qualquer pacote ACS.
