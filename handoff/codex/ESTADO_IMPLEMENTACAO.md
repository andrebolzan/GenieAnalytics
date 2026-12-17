# Estado real da implementação

**Observado em:** 16/12/2026  
**Código-base:** `1bcb40d`; HEAD do repositório: `27759eb`.  
**Regra de leitura:** implementação encontrada em fonte não equivale a validação funcional.

## Implementado no código; não validado em runtime nesta missão

### Arquitetura e dados

- Backend Node.js/ESM com Fastify em `backend/src/server.mjs`.
- Frontend React/TypeScript/Vite em `frontend/src/`.
- MongoDB é a origem operacional de CPEs, tasks e faults. As consultas do Analytics usam projeções e leituras; histórico, controle, usuários, preferências e recomendações ficam no PostgreSQL.
- A coleta percorre `devices` depois de 10 segundos do início e depois no intervalo `ANALYTICS_CPE_SAMPLE_INTERVAL_MS` (padrão de fonte: 50 minutos). O código lê o inventário do Mongo e grava snapshots, alterações, clientes/visinhos Wi-Fi e estado no PostgreSQL. Não força Inform nem escreve parâmetros nas CPEs.
- O serial number é a chave histórica. Seriais ausentes ou duplicados são ignorados pelo coletor; o alerta visual para o operador não foi confirmado.
- O schema é criado/ajustado por `initHistoryStore()` durante a inicialização. Não há migração SQL versionada separada para as tabelas de histórico descritas abaixo.

### CPE, histórico e diagnóstico

- Lista de CPE com busca, facetas, filtros por fabricante/modelo e preferência de colunas por usuário.
- Ficha dedicada com guias de resumo, CPU, Wi-Fi Analyzer, clientes, diagnóstico, histórico do ciclo de vida, configuração/diff, logins, vizinhos, reboot e timeline.
- CPU: amostras com timestamp, PostgreSQL e retenção configurável (padrão 30 dias).
- Ciclo de vida: primeira observação, mudança de MAC/firmware/login, offline/retorno, abandono e arquivamento. A marcação de abandono usa `last_inform` e não deve atualizar `observed_at` artificialmente.
- Configuração/diff: valores aprovados por `sanitizeSnapshotFields`; mudanças gravadas em `cpe_changes`, com retenção padrão de 7 dias. Segredos não devem ser incluídos.
- Wi-Fi Analyzer: normalização de rádios/canais e site survey para apresentação por canal. Site survey tem retenção de 7 dias na limpeza atual.
- Clientes Wi-Fi e vizinhos observados: estado por CPE em PostgreSQL e janela recente de duas coletas. O código de vizinhos deriva de Hosts/DHCP; não prova topologia LLDP.
- Reboots: `UpTime`/`Uptime` do modelo é convertido para inteiro seguro de segundos. O coletor registra queda de pelo menos 120 segundos quando compara o mesmo caminho de parâmetro e amostras recentes. Eventos ficam por 30 dias e a tela/summary consulta 7 dias. A causa do reboot não é coletada.
- Timeline: combina eventos do ciclo de vida, alterações de parâmetros, mudanças de canal e reboot na guia própria, janela de 7 dias. O histórico de ciclo de vida permanece separado.

### Dashboards e administração

- Home agrega overview, distribuição de fabricante/modelo/firmware, qualidade dos campos e ciclo de vida.
- Saúde do host Analytics é exibida como guia informativa do processo/host (CPU, memória, carga, disco, uptime da aplicação). Não é telemetria administrativa do GenieACS.
- Estabilidade: uptime médio recente, eventos de reboot e ranking de fabricante/modelo, desde que haja uptime reportado.
- Sinal Wi-Fi global: média somente de RSSI entre -100 e -1 (tratado como dBm), contagem fraca em -71 dBm ou menos, com clientes vistos em duas janelas de coleta. `X_RSSI` é preferido no normalizador; `SignalStrength` positivo não entra na média.
- Conformidade de firmware: o administrador pode salvar uma versão recomendada por fabricante/modelo em `app_settings` PostgreSQL. A comparação é textual/exata contra a última coleta armazenada. Modelos sem recomendação ficam fora do denominador; firmware vazio conta como não conforme para modelo configurado.
- Usuários, sessão, ACL de mapa, conexões Mongo e settings de aplicação são geridos por rotas administrativas e persistidos no banco de controle PostgreSQL.
- Há catálogo/preview/salvamento/exportação CSV de relatórios.
- Há cadastro de CEP/endereço/coordenadas e pontos do mapa com ACL.

## Incompleto, ausente ou ainda sem validação

| Área | Estado observado |
|---|---|
| Wi-Fi Score | Não encontrei score 0–100 na API ou ficha. Definir pesos e comportamento sem dados antes de implementar; não inventar nota. |
| Tráfego WAN/LAN | Não encontrei amostragem histórica de contadores de bytes. Definir caminhos TR-181/TR-098, camada WAN e reset/overflow dos contadores. |
| Redis | Não há integração no backend ou compose atual. |
| Vizinhos LLDP/topologia | A guia existe, mas os dados atuais vêm de hosts/DHCP/AssociatedDevice; topologia LLDP completa não está implementada. |
| Motivo de reboot | Não reportado; o evento é inferido por queda de uptime. |
| Recomendação de firmware | Código de configuração existe, mas depende de cadastro administrativo; não há baseline de provedor embutida. |
| Duplicidade de SN | Coletor evita associar histórico a SN duplicado; aviso contextual na lista ainda precisa ser confirmado/implementado. |
| OUI | Não há base OUI local confirmada para fabricante de dispositivos clientes. |
| UX dos três temas | O código tem classes/estilos e screenshots no repositório; não foi feita comparação visual atualizada nesta missão. Os temas compartilham os principais componentes de navegação; não presumir que a arquitetura de navegação seja distinta por tema. |
| Ações da UI | Há código de filtro no clique do gráfico de fabricante e navegação por hash; não foram exercitados em browser nesta missão. |
| Execução completa | Sem build, API real, PostgreSQL/Mongo, login real ou smoke test desta versão. |

## Divergências com o handoff Gemini

- `../02_ESTADO_ATUAL.md` e `../04_BACKLOG_PRIORIZADO.md` ainda dizem que uptime normalizado e timeline unificada estão pendentes; as funções `getCpeReboots`, `getCpeStabilitySummary` e `getCpeTimeline`, tabelas e interfaces existem em `backend/src/history.mjs`, `backend/src/server.mjs` e `frontend/src/CpeWorkspace.tsx`.
- `../08_CONTRATOS_API_E_DADOS.md` lista `/cpe` e `/dashboard/summary`; esses caminhos não aparecem no registro de rotas atual. Use [`DEFEITOS_TECNICOS.md`](DEFEITOS_TECNICOS.md) e a lista de `backend/src/server.mjs` como referência até Gemini reconciliar os documentos.
- `../16_RELATORIO_FINAL_GEMINI.md` afirma que a transferência tem 100% de integridade e que comandos estão padronizados. Nesta missão foram identificados scripts com alvo de Compose de produção, empacotamento que inclui `.env`, ausência de Node/npm e rotas documentadas divergentes. Essa afirmação não foi verificada por este Codex.
