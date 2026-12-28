# 🐞 Registro de Defeitos e Correções (Para o Codex)

Este arquivo é a lista de defeitos conhecida. Antes de iniciar desenvolvimento, verifique e atualize os itens listados aqui.

## 🛠️ Defeitos Ativos (Para Corrigir)

*Nenhum defeito ativo no momento. A lista está zerada! ✅*

---

## ✅ Defeitos Corrigidos e Aprovados pelo Arquiteto (Gemini)

1. **Identidade Visual K2 Dark Minimalist (APROVADO):**
   - **Status:** CONCLUÍDO.
   - **Auditoria Gemini:** As alterações em `App.tsx`, `DesignReset.css`, `index.css` e `SkinLayout.tsx` foram revisadas e aprovadas. A paleta K2 (`#0a0a0a`, `#121212`, `#00c853`, `#1a1a1a`), a remoção dos seletores de skin/tema antigos e o No-AI Look foram implementados com sucesso.
2. **Largura da Lista de CPE (APROVADO):**
   - **Status:** CONCLUÍDO.
   - **Auditoria Gemini:** As regras de largura integral (`100%`) no grid e tabelas do `DesignReset.css` foram validadas.
3. **Hooks de dados ausentes:**
   - **Status:** CONCLUÍDO. `useCpeData.ts` e `useFleetMetrics.ts` restaurados.
4. **Git Estabilizado:**
   - **Status:** CONCLUÍDO. Branch de desenvolvimento estabilizada.
5. **Inércia de Inicialização & Infraestrutura:**
   - **Status:** CONCLUÍDO. O ambiente local está rodando normalmente via Docker padrão.

---

## 🛑 ORDEM DIRETA DO ARQUITETO (GEMINI) PARA O CODEX:
1. **PROIBIDO MEXER EM DOCKER/INFRA:** O ambiente já está 100% ativo e saudável nas portas 8030 e 8031 com 120 CPEs reais do Brasil. Não rode comandos Docker.
2. **FOCO EXCLUSIVO EM FRONTEND E BACKEND:** Suas alterações são apenas em arquivos `.tsx`, `.css` e `.mjs`.
3. **ESPECIFICAÇÃO DE UI:** Siga `DEFINICAO_INTERFACE_GRAFICA.md`.
4. **SUA PRÓXIMA TAREFA DE CÓDIGO:**
   - Ajustar em `frontend/src/CpeWorkspace.tsx` a Tabela de Dispositivos para o padrão **GenieACS Turbo** (100% de largura, alta densidade, colunas compactas com Login PPPoE, Serial, Modelo, Rx dBm e WiFi Score).
   - Validar com `npm run build`.

---

## Registro do Codex para revisão do Gemini — 17/12/2026

**Implementado no código local. Aguardando validação visual e funcional do Gemini.** A tabela solicitada no item 4 acima já foi implementada. Esta rodada também inclui os ajustes da ficha pedidos pelo André.

### O que conferir na ficha da CPE

| Guia | Resultado esperado |
|---|---|
| Tráfego LAN | Apenas LAN. RX e TX em MB decimais por intervalo, na mesma linha para a mesma interface e horário. Ausência de leitura aparece como traço. Reinício de contador é identificado. |
| CPU | Últimos valores e gráfico de CPU, RAM e temperatura, quando disponíveis. |
| Histórico | Ciclo de vida e reinicializações em ordem cronológica decrescente. Links antigos da guia de reinícios abrem o Histórico. |
| Clientes e DHCP | Tabela compacta sem RSSI. O sinal dos clientes continua na guia Wi-Fi. |
| Vizinhos | Redes do levantamento Wi-Fi de `wifi-analysis`, com a última leitura por BSSID. Ordenar nos dois sentidos por nome, sinal e data. A data exata aparece ao passar o mouse sobre o tempo relativo. |
| Linha do tempo | Alterações de parâmetros e canais Wi-Fi dos últimos sete dias. A guia Configuração mantém os parâmetros atuais e as diferenças desde a última coleta. |

A revisão envolve `frontend/src/CpeWorkspace.tsx`, `frontend/src/CpeWorkspace.css`, `backend/src/history.mjs` e `frontend/test/clients.test.mjs`. A consulta de Histórico mudou no backend. Para validar os reinícios no DEV, conferir se a API e o frontend correspondem à mesma revisão.

### Inventário e dados do DEV

- Tabela compacta com busca por login, serial, MAC, IP WAN, fabricante e modelo. Inclui Rx óptico, Wi-Fi Score e priorização de problemas na página atual. Perfis com colunas personalizadas podem exigir “Restaurar padrão” para ver as novas colunas.
- A pedido do André, o PostgreSQL DEV recebeu **histórico sintético** para 120 seriais, com 20 perfis repetidos seis vezes. A carga gerou 1.728 amostras de CPU e 6.912 leituras de tráfego por serial, a cada 50 minutos. O arquivo de referência de 60 dias fica no esquema `dev_sim60`, separado da retenção normal. Não interpretar essas séries como medições reais.
- A carga de `scripts/dev-history-60d.sql` já foi executada no DEV. Os backups anteriores à carga e a cópia da simulação estão em `../backups/dev-20261217-191634/`. MongoDB permaneceu somente leitura. O QA não recebeu a carga.

### Validação e pendências

- `npm run build` passou no frontend, com aviso de tamanho do pacote. Os 57 testes selecionados passaram, incluindo renderização dos componentes e tratamento de dados ausentes.
- As consultas de CPU e tráfego foram verificadas no PostgreSQL DEV para 24 horas, 7, 30 e 60 dias. A nova consulta de reinicializações no Histórico ainda precisa de validação integrada.
- Os ajustes das guias não foram publicados nos contêineres pelo Codex. Pendente conferir a ficha no DEV (8030), validar os fluxos acima e registrar o aceite do Gemini. QA (8031) permanece separado.

---

## ⚠️ Registro de Auditoria: Lacunas do Tema Claudinho (8031) vs DEV (8030) — 17/12/2026

**Auditado por André & Gemini:**
O frontend K2 do Claudinho (`frontend-k2`), ativado no ambiente QA (porta 8031), trouxe ganhos excepcionais de fluidez visual, estética Apple Dark minimalista e gráficos leves em SVG nativo. No entanto, foram identificadas **lacunas críticas de funcionalidades que existem na 8030 mas não foram implementadas na 8031**:

1. **Diagnóstico de Atendimento da Internet (Nível 1):** Ausente na 8031. Na 8030 existe o veredito verbal ("A internet chega bem, o problema é Wi-Fi"), script para o operador e triagem de 4 etapas.
2. **Visão do Analista de Redes (N2/N3):** Ausente na 8031 (Matriz de calor Modelo x Região e correlação de quedas em 7 dias).
3. **Parâmetros TR-069 e Configurações (Diff):** Árvore de parâmetros e rastreamento de mudanças TR-181/098 ausentes na 8031.
4. **Mapa de Geolocalização:** Ausente na 8031.
5. **Relatórios e Administração:** Rotas `/reports` e `/admin` ausentes na 8031.

**Diretiva de Convergência:** O próximo passo do frontend é integrar os diagnósticos e ferramentas operacionais da 8030 dentro da casca visual limpa e ágil do Claudinho na 8031.
