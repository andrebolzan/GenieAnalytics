# Diretrizes de UI/UX — Referências GACS (UniFi) e NetBox

Este documento define os padrões de interface e usabilidade para o GenieACS Analytics, baseando-se no minimalismo elegante da Ubiquiti (UniFi/GACS) e na clareza estrutural do NetBox.

## 1. Análise de Aderência Atual

### O que já existe (Implementado)
- **Sistema de Temas:** Suporte a temas dinâmicos (GACS Dark e NetBox Light).
* **Navegação Lateral:** Estrutura de sidebar persistente conforme o padrão de dashboards modernos.
- **Hierarquia de Informação:** Uso de cards para métricas e tabelas paginadas para inventário.
- **Ficha da CPE:** Organização em abas para separar Visão Geral, CPU, Wi-Fi e Histórico.

### O que falta (Lacunas)
- **Consistência de Espaçamento:** Alguns painéis ainda usam paddings genéricos que quebram a sensação "premium".
- **Feedback Visual de Ações:** Transições suaves ao alternar abas ou carregar dados (Skeleton screens).
- **Tipografia:** Maior contraste entre títulos (Série/SN) e metadados (Model/FW) para reduzir carga cognitiva.
- **Micro-interações:** Hover states mais sutis e ícones consistentes (Lucide-React) em todos os botões.

## 2. Lógica de Referência e Navegação

Cada tema não deve ser apenas uma "skin" de cores, mas sim uma representação da filosofia de navegação da sua referência original.

### Estilo UniFi (GACS) — Minimalismo Contextual
- **Foco:** Dispositivo como centro do universo.
- **Navegação:** 
  - O clique no nome/SN abre a ficha dedicada da CPE, com guias e retorno explícito para a lista.
  - Não usar modal nem painel sobreposto para a ficha: o dono do produto já informou que a janela atrapalha o uso e pediu navegação por páginas/guias.
  - **Breadcrumbs Dinâmicos:** Devem permitir voltar rapidamente da guia para a ficha, lista e fabricante.
  - **Tema Sugerido:** `gacs` (Dark Blue / UniFi).

### Estilo NetBox — Hierarquia Relacional
- **Foco:** Inventário estruturado e rastreabilidade.
- **Navegação:**
  - Baseada em **Abas Fixas e URLs persistentes**. Cada elemento (Interface, IP, Host) tem sua própria visualização dedicada.
  - **Sidebar Funcional:** Deve agrupar itens por categoria (Infraestrutura, Dispositivos, IPAM), permitindo saltar entre diferentes tipos de objetos rapidamente.
  - **Tabelas de Alta Densidade:** A navegação ocorre muito através de filtros rápidos em colunas.
  - **Tema Sugerido:** `netbox` (Light/Blue).

### Tema Atual (Dark Purple) — Dashboard de Operação
- **Foco:** Monitoramento do parque de CPE e resposta rápida.
- **Navegação:**
  - Manter páginas distintas para Painel, CPEs, Tasks e Mapa; cartões e gráficos levam ao inventário/diagnóstico relacionado.
  - **Alert-First:** A navegação deve ser induzida por alertas (clicar num erro leva direto ao diagnóstico).
  - **Tema Sugerido:** `current` (Dark Purple).

## 3. Matriz de Diferenciação de Usabilidade

| Recurso | UniFi (GACS) | NetBox | GACS |
|---|---|---|---|
| **Click no SN** | Abre ficha dedicada | Abre ficha dedicada | Abre ficha dedicada |
| **Abas de CPE** | Abas de ficha | Abas de ficha | Abas de ficha |
| **Filtros** | Contextuais (Dropdowns) | Sidebar lateral de filtros | Barra de busca global |
| **Mapa** | Visualização imersiva | Vínculo de Localização/Site | Overlay de status no ponto |

## 4. Sugestões de Melhoria Arquitetural

1. **Navegação por Tema:** Diferenciar a estrutura visual (barra horizontal GACS, sidebar NetBox e layout atual), preservando a ficha dedicada sem modal em todos os temas.
2. **Navegação do Objeto:** Manter SN, guia e caminho de retorno claros durante a ficha da CPE.
3. **URL-Driven Tabs:** Refletir SN e guia no hash da aplicação (`#/cpe/SN/wifi`), permitindo deep link e voltar/avançar do navegador.

## 3. Sugestões de Melhoria

1. **Interface "Lighter":** No tema Dark, reduzir o brilho das bordas secundárias para dar profundidade aos painéis principais.
2. **Abas Técnicas:** Manter as guias da CPE como controles de aba acessíveis, persistidos na URL.
3. **Status Real-time:** Melhorar a visualização do "Online/Offline" com indicadores pulsantes discretos (estilo UniFi).
4. **Gráficos Minimalistas:** Remover grids desnecessários nos gráficos ECharts, focando apenas na linha de tendência e eixos essenciais.

## 4. Próximos Passos para o Codex
- Consultar este arquivo antes de criar novos componentes de UI.
- Priorizar o uso de variáveis CSS (`--ui-bg`, `--ui-accent`) para manter a compatibilidade entre temas.
- Manter a "Usabilidade de Engenheiro": rápida, direta e com dados brutos disponíveis sob demanda.

## 5. Personas e KPIs de Decisão

### Perfil: Gerente (KPIs Globais)
- **O que busca:** Saúde financeira e operacional do parque.
- **KPIs Essenciais:** 
  - % de conformidade de Firmware (Segurança).
  - Taxa de Churn sugerida por "Abandono" de CPE.
  - Modelos com maior índice de instabilidade (Uptime < 24h).

### Perfil: Analista de Suporte (Diagnóstico Local)
- **O que busca:** Resolver o problema do assinante agora.
- **KPIs Essenciais:** 
  - WiFi Analyzer (Interferência vs. Canal atual).
  - Histórico de IP WAN (Quedas de sessão PPPoE).
  - Lista de dispositivos ativos vs. sinal WiFi individual.

## 6. Regras de Consistência de Interface

Para garantir uma navegação intuitiva, o Codex deve seguir estas separações de dados:

1. **Guia "Histórico":** Exclusiva para eventos de **Ciclo de Vida** do dispositivo.
   - Eventos permitidos: `Primeira vez visto`, `Login detectado/alterado`, `CPE offline (Abandono)`, `CPE retornou online`, `Arquivamento`.
   - **NÃO** deve conter mudanças de parâmetros técnicos (ex: troca de SSID, canal, DNS).

2. **Guia "Configuração":** Centraliza o estado técnico e suas **evoluções**.
   - Deve mostrar os **Parâmetros Atuais** (Snapshot).
   - Deve conter o **Histórico de Alterações** (Diffs de configuração), permitindo ver o que mudou no rádio ou rede nos últimos 7 dias.
   - Não misturar eventos do ciclo de vida nessa guia.

## 7. Histórico de Evolução Arquitetural

### Sessão 16/12/2026 — Auditoria e Expansão v0.9.0 (notas da análise)
- **Auditoria Inicial:** Identificada necessidade de transição de "Inventário Estático" para "Análise de Ambiente".
- **Decisão WiFi Analyzer:** Implementada visualização de parábolas (Frequência vs RSSI) para diagnóstico de interferência.
- **Consistência Semântica:** Separada a aba `Histórico` (Ciclo de Vida) da aba `Configuração` (Parâmetros + Diffs).
- **Definição de Personas:** Criadas visões distintas para `Gerente` (KPIs Globais) e `Suporte` (Diagnóstico Individual).
- **Automação de QA:** Revisão documental solicitada para esta sessão; não há cron de auditoria configurado no repositório.
- **Referência Visual:** Consolidado o uso de UniFi (GACS) e NetBox como pilares de UX.

### Continuidade Codex — decisões aplicadas
- A sugestão de modal no estilo GACS foi substituída pela preferência explícita do dono: ficha em página/guia, sem janela modal.
- A navegação da CPE deve refletir SN e guia na URL para deep link e voltar/avançar.
- A guia **Histórico** contém apenas eventos de ciclo de vida; **Configuração** reúne parâmetros atuais permitidos e diff seguro de 7 dias.


## Notas de revisão local — 16/12/2026

- Tag local v0.9.1-preview: reset de navegação e UX CPE, sem modal.
- Tag local v0.9.2-preview: relatório read-only allowlisted, preview/CSV e saved reports por usuário em PostgreSQL.
- v0.9.3-preview tagueada localmente (`f0ffdd1`): abandono usa o último Inform da CPE, KPIs lifecycle no dashboard e eventos idempotentes; validação apenas com PostgreSQL local e fixture sintética.
- A coleta real pelo ACS não ficou disponível: SSH ao endereço fornecido expirou. Não houve dump/import de dados reais.
- Redis, APIs/processos separados e instalador Git continuam pendentes; Redis deve depender de medição em volume representativo.

### Continuidade v0.10.0-preview
- Frontend Vite/Nginx e API Fastify usam imagens/serviços separados no Compose local; sessão permanece same-origin pelo proxy.
- A alteração passou build, health, login e renderização Chromium local. TLS e deploy separado em produção ainda não foram homologados.
