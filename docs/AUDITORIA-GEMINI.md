# Auditoria Técnica e Arquitetural — GenieACS Analytics
**Data:** 16/12/2026  
**Auditor:** Gemini (Arquiteto Revisor & QA)

## 1. Status do Ambiente e Execução
- **Aplicação:** Ambiente local Docker; v0.10.0-preview usa Nginx/frontend e API Fastify em containers separados; sem acesso ACS real.
- **Backend:** Node.js (Fastify) com PostgreSQL (Histórico) e MongoDB (Operacional).
- **Frontend:** React + Vite + ECharts.
- **Portas:** 127.0.0.1:8030 e 127.0.0.1:3080 (frontend/proxy); 127.0.0.1:5433 (PostgreSQL); 127.0.0.1:27019 (MongoDB). API não publica porta no host.
- **Redis:** **NÃO IMPLEMENTADO**. Documentação e inspeção de processos confirmam que o Redis permanece no roadmap futuro, sem containers ativos ou código de integração nesta versão.

## 2. Aderência às Especificações (MD)
- **Estimativa de Aderência:** em revisão funcional local. Não atribuir percentual sem matriz de aceite atualizada; a prévia não foi validada com MongoDB ACS real.
- **O que funciona bem:**
  - Arquitetura de bancos separada (PostgreSQL para controle, MongoDB Read-Only).
  - Health check respondendo status OK para ambos os bancos.
  - Estrutura de rotas administrativa e de autenticação implementada no `server.mjs`.
  - Frontend com `CpeWorkspace.tsx`, guias de CPU, mapa, diagnóstico, histórico, configuração, clientes e WiFi Analyzer; ficha sem modal e guia refletida na URL.
  - Integração com ViaCEP para geolocalização manual.
- **Divergências/Pendências:**
  - A v0.9 (definida no `AGENTS.md`) menciona arquivos como `backend/src/cpe.mjs` que não foram localizados na estrutura atual (possivelmente consolidados no `server.mjs` ou `history.mjs`).
  - Os temas têm estruturas distintas de navegação (sidebar, barra horizontal GACS); o reset de layout foi exercitado com screenshots locais e foi conferido na build integrada, incluindo donut/top 5 e páginas Tasks.
  - Coleta automática de 50 minutos passou com fixture local; teste de carga em parque real continua pendente.

## 3. Análise de Pontos Críticos
- **Segurança:** 
  - ACL de Mapa implementada via `mapReadAccess` e `mapWriteAccess`.
  - Rotas sensíveis protegidas por `preHandler: adminOnly`.
  - **Ponto de melhoria:** Validar se a regra de "um contrato = uma residência" está sendo forçada no SQL ou apenas no filtro de retorno.
- **UX/Performance:**
  - O uso de ECharts no frontend está bem estruturado para séries temporais.
  - A amostragem de 50 min evita sobrecarga no MongoDB.
- **Tratamento de Falhas:**
  - Sistema de `validateModeConfiguration` impede o uso de bancos de produção em ambiente de desenvolvimento.

## 4. Checklist de Correções e Pendências (Ordenado)

1. [x] **Consolidação v0.9:** As funções estão nos arquivos `server.mjs` e `history.mjs`; `cpe.mjs` não existe neste checkout.
2. [x] **Login local:** Testados login admin/viewer e fluxo Painel → lista → ficha no Compose. Isso não é teste ACS real.
3. [x] **Diff de configuração:** Filtro conservador, retenção padrão de 7 dias e resposta local sem SSID, segredo, hosts ou métricas voláteis.
4. [ ] **Mapa ACL por residência:** ACL de leitura/escrita existe; política por contrato não foi validada com dados reais. Mapa permanece restrito por permissão.
5. [ ] **Redis (Roadmap):** Não implementado; permanece futuro.
6. [ ] **Ícones de fabricante (OUI):** A guia usa ícone genérico; base OUI com atribuição provável continua pendente.
7. [x] **Migração inicial em banco descartável:** URI sintética legada migrou para envelope criptografado; credenciais não apareceram em texto claro e o banco temporário foi removido.

---
**Nota de Continuidade:** v0.9.1, v0.9.2 e v0.9.3 foram registrados em checkpoints locais. Build e recriação foram agrupadas por entrega coesa; validação local não representa validação contra ACS real.

**Correção de direção:** a sugestão de modal/side-panel para ficha GACS conflita com a orientação explícita do dono, que considera a janela incômoda e quer páginas/guias com SN clicável. A ficha dedicada sem modal prevalece. As guias devem ser refletidas na URL para deep link e voltar/avançar.


**Decisões desta sessão:** `admin/admin` é somente para Compose local com `APP_MODE=development`; produção não recebe essa credencial. Build/smoke local, migração descartável, relatórios API/UI e lifecycle passaram. A tag v0.9.3 está registrada localmente; sem push nem teste ACS real. A tentativa SSH expirou e nenhuma base real foi copiada.


**Revisão v0.9.3:** abandono usa último Inform e não duplica eventos; retorno permite novo ciclo; arquivamento aguarda 30 dias de ausência. KPIs PostgreSQL aparecem no dashboard. Build/API/Chromium e thresholds sintéticos passaram.

**Revisão v0.10.0-preview** (`e290cd2`, tag local): imagens frontend/API separadas; Compose validado; health 200, login/cookie e endpoint administrativo passaram através do proxy nas portas 3080/8030; Chromium renderizou a tela de login. PostgreSQL e MongoDB locais mantêm as mesmas fixtures. Falta validar TLS/proxy e rollback no instalador de produção.
