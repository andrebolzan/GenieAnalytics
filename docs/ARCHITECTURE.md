# Arquitetura

## Processos e confiança

O navegador usa a SPA React publicada pelo Nginx em `/analytics/`. A interface é compilada com Vite. `map-ui` fornece o mapa Leaflet e as ações de arquivamento como pacote local do frontend. O backend Fastify atende `/analytics/api/` e executa o coletor no mesmo processo. Mantenha uma instância por banco. As sessões, a prévia de importação e o bloqueio de arquivamento ficam em memória.

Ambas as imagens usam Node.js 24.24.0 no build e instalam dependências com `npm ci`. O estágio final da interface contém Nginx 1.27.5 e os estáticos. O driver PostgreSQL local em `backend/vendor` é uma dependência declarada no lockfile.

| Camada | QA | PRD |
|---|---|---|
| Entrada | HTTP em 127.0.0.1:3082 | HTTPS em 8030 |
| API | analytics:3080 na rede interna | Gateway Docker em 3085 com rede host |
| PostgreSQL 16 | history-db:5432 em volume isolado | 127.0.0.1:5434 em volume persistente |
| MongoDB 7 | mongo:27017 sintético | Serviço GenieACS existente, leitura |
| NBI | Bloqueada | Tarefas explícitas e autorizadas, porta 7557 |

O login Analytics usa o PostgreSQL. O login GenieACS valida o usuário da coleção `users` e conserva a origem na sessão. A sondagem de saúde verifica conectividade. Para avaliar a coleta, consulte também a hora do último ciclo completo e as contagens de falhas.

## Fluxo de coleta

O GenieACS recebe informações das CPEs e mantém os documentos no MongoDB. A aplicação consulta a coleção devices em modo somente leitura. O número de série em _deviceId._SerialNumber identifica a CPE. O _id do MongoDB identifica o documento. Confira a unicidade do serial antes de associar históricos. Os parâmetros de InternetGatewayDevice e Device podem trazer valor em _value e horário em _timestamp. A disponibilidade varia por fabricante.

O backend normaliza as leituras, compara o estado anterior e persiste as diferenças no PostgreSQL. O intervalo configurado é 3.000.000 ms (50 minutos). A leitura não dispara uma consulta TR-069 à CPE. Uma mudança que ocorrer e for revertida entre leituras pode passar despercebida.

## Operações do GenieACS

A API consulta `devices`, `tasks` e `faults` em modo somente leitura. A associação usa o ID exato da CPE e o canal `task_<id>`. A revisão autenticada da seleção perde validade se os dados conferidos mudarem ou a API reiniciar. A autorização e a revalidação ocorrem no servidor. Apenas a NBI executa alterações no GenieACS. Uma tarefa sem correspondência de criação local aparece como externa, sem atribuição de usuário.

`nbi-audit.mjs` cria a tabela e os índices em uma transação com o marcador `nbi-operations-v1`. Antes de cada requisição, a API persiste `requested` e depois `sent` com o horário de início do envio. Um identificador único impede repetir o mesmo pedido e um índice parcial impede envios simultâneos ao mesmo alvo. O processo não mantém uma transação aberta durante a comunicação com o ACS. Cada cancelamento, limpeza ou nova tentativa cria um registro próprio. A resposta persistida é um resumo controlado, com código HTTP e identificadores disponíveis. O registro não contém os parâmetros nem o corpo bruto da NBI.

O resultado pode ser `queued`, `completed`, `failed`, `unknown` ou `cancelled`. A cada dois minutos, a API em PRD verifica até 50 pendências com ID em duas consultas em lote, sem ciclos concorrentes. Acompanhamento de resultados indeterminados com ID dura até 24 horas após a solicitação. Envios interrompidos há mais de cinco minutos passam a indeterminados. Falha vinculada confirma falha. A ausência da tarefa e da falha não confirma execução. Sem ID, não se tenta associar uma tarefa por coincidência de horário. Nenhum ciclo reenvia comandos. A auditoria permanece após a limpeza no ACS.

## Indicadores e classificação comercial

`fleet-summary.mjs` lê uma projeção técnica do MongoDB, exclui arquivadas e rejeita seriais vazios ou duplicados antes do recorte. Reutiliza a leitura por até 45 segundos na mesma origem e com as mesmas exclusões. A prévia e a gravação do catálogo renovam a leitura. A telemetria do PostgreSQL exige correspondência de serial e ID.

| Indicador | Resultado e população |
|---|---|
| Presença | Online pela janela do Inform entre equipamentos com Inform válido. |
| Estabilidade | Uptime superior a 24 horas entre amostras dos três últimos intervalos. |
| Recorrência | Duas ou mais quedas de uptime em sete dias entre CPEs com pelo menos uma queda detectada no período. |
| Wi-Fi | Média dos RSSI de −100 a −1 dBm. Sinal fraco abaixo de −70 dBm. Clientes vistos em dois intervalos, com Inform recente. A cobertura das CPEs exige RSSI válido. |
| Firmware | Versão observada igual à recomendada para fabricante, modelo técnico e revisão exatos. Ausência de revisão, recomendação ou versão exclui a CPE da avaliação. |

A cobertura usa o total único do recorte. O resultado divide pelos avaliados. Sem população avaliada, o resultado fica indisponível. As distribuições de grupos e tags admitem sobreposição. O arquivo é indicado separadamente. No mapa, a ACL de leitura controla a distribuição geográfica.

`equipment-catalog.mjs` usa uma única tabela de eventos. A última revisão por tipo e ID representa o cadastro atual. A remoção acrescenta uma revisão com valor nulo. O catálogo comercial é independente dos caminhos TR-069. Cada regra exige fabricante e outra característica discriminante. Identificações equivalentes exigem evidência. A correspondência é exata, com normalização de OUI. Cruzamentos entre modelos bloqueiam a gravação. A resolução recusa resultados ambíguos e prioriza a exceção individual. Uma lista individual vazia remove a herança daquele campo.

A confirmação valida revisão e impacto, serializa alterações em transação e registra a remoção de vínculos com valor anterior, novo valor, autor e data. Nenhuma tag nativa é alterada. A API única acompanha `backup_policies` em `app_settings` e registra o último resultado por banco, incluindo a data local da agenda para evitar duplicação. Um trabalho por vez usa `pg_dump` ou `mongodump` e cifra o tar.gz com age antes da publicação por renomeação no volume persistente. A agenda requer ativação explícita em produção. A lista de usuários reflete sessões em memória da instância única da API, sem cookies ou identificadores de sessão.

## PostgreSQL

| Domínio | Tabelas | Interpretação |
|---|---|---|
| Acesso | app_users, app_acl, cpe_list_profiles | Usuário, perfis de acesso ao mapa e preferências de lista. |
| Catálogo | equipment_changes | Revisões de modelos, grupos, tags e exceções individuais. |
| Auditoria NBI | nbi_operations | Solicitação, envio, autoria, alvo, referências, resposta sanitizada, verificação e conclusão de cada tentativa. |
| Controle | app_settings, mongo_connections, app_migrations, saved_reports | Configuração, conexões protegidas, migrações e relatórios. Preserve a chave de configuração com os volumes. |
| Inventário | cpe_current_state, cpe_snapshots, cpe_changes | Estado atual, fotografias e diferenças por sn. Mudanças DNS por 90 dias e demais diferenças por 7 dias por padrão. |
| Identidade | cpe_lifecycle_events, cpe_login_history, cpe_identity_history | Trocas de login e identificadores observados. |
| Disponibilidade | cpe_uptime_state, cpe_reboot_events | Queda do uptime e motivo opcional reported_reason. |
| Telemetria | cpe_cpu_samples, cpe_traffic_samples | CPU de 0 a 100 por device_id com amostras por 30 dias. Tráfego por sn, rede, origem, sentido e instante. |
| Rede local | cpe_neighbors, cpe_wifi_clients | Vizinhos e estações associadas com primeira e última observação. |
| Rádio | cpe_wifi_channel_history, cpe_wifi_site_survey_samples | Canal por rádio e tempo observado até last_seen. Redes vizinhas por BSSID, canal, RSSI e horário. |
| Arquivo | cpe_archives | Ficha e linha de inventário congeladas pelo SN com autoria e horário. |
| Geografia | cpe_locations | Um registro por device_id associado ao serial, com CEP, endereço, coordenadas, autor e horário. |

O esquema é inicializado em `backend/src/history.mjs`. A migração de controle e as permissões ficam em `control.mjs`. Preserve a chave de configuração junto com as conexões cifradas. A migração histórica de eventos de login em `backend/scripts` é manual e não faz parte da instalação.

O [catálogo de parâmetros](cpe-mappings.json) está vazio. Registre somente caminhos TR-069 observados para a combinação exata de fabricante, modelo e firmware, com evidência e data de homologação. Não deduza parâmetros a partir de outra CPE.

## Origem da telemetria

A projeção de leitura usa folhas TR-098 e TR-181. A rede local cruza Hosts e AssociatedDevice pelo MAC. A análise separa canais configurados de varreduras vizinhas. CPU, RAM e sensores usam o horário do parâmetro e uma janela de dois intervalos para leituras recentes. A gravação de CPU usa um bloqueio transacional por serial e compara o instante de origem entre caminhos padrão e proprietários. A consulta agrupa duplicatas legadas sem alterar os registros. Os snapshots preservam os horários de RAM e temperatura sem mudança de esquema. A leitura de `VirtualParameters.vSinal_RX` depende da opção administrativa.

O Dashboard Geral e o Dashboard de KPIs compartilham a mesma leitura de inventário e amostras. O filtro de fabricante do índice de estabilidade usa apenas CPEs com uptime recente no denominador.

Rede Local diferencia o horário da associação e o horário do RSSI. Leituras antigas não sustentam alertas em Atendimento. A API associa clientes e hosts por MAC e usa o histórico PostgreSQL para identificar dispositivos ausentes na leitura atual. Concessões e SSIDs vêm diretamente das folhas permitidas. A inicialização em PRD calcula o próximo horário de coleta a partir do último snapshot e do intervalo normal. `health.collection.nextScheduledAt` indica o próximo ciclo.

A função `mapPermissions` resolve a ACL local individual antes da ACL de grupo em `app_acl`. Os grupos `redes` e `gerente` começam sem concessão coletiva. O grupo gerente mantém o perfil interno `gerencia`. Administração conserva acesso completo e Atendimento fica restrito. Contas GenieACS usam apenas os grupos vinculados, sem herdar exceções de contas locais homônimas. Conflitos entre grupos externos não administrativos resultam em Atendimento. A ordem das guias fica em `cpe_list_profiles.preferences` com chaves distintas por origem e atualização parcial para preservar colunas.
