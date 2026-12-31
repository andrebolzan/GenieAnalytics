# API HTTP

Prefixo `/analytics/api/`. O Nginx encaminha o caminho completo. Envie JSON e mantenha o cookie `analytics_session` no mesmo host. O login aceita `username`, `password` e `source` com valor `analytics` ou `genieacs`. A troca da senha GenieACS ocorre no próprio GenieACS. A sessão dura até oito horas e é perdida quando a API reinicia.

A saúde, a tentativa de login, a consulta de sessão e o logout não exigem sessão prévia. As demais rotas exigem autenticação. A API retorna 401 para sessão ausente, 403 para permissão insuficiente e 409 para conflitos como SN duplicado.

## Permissões

- Administração controla usuários, conexões, firmware, importação e serviços. `GET admin/services` mede PostgreSQL, MongoDB e, em produção, a disponibilidade TCP local de CWMP, NBI, FS e UI. Serviços sem sonda aparecem como não monitorados.
- Atendimento usa a pesquisa restrita. Redes e Gerência podem consultar IDs e arquivar. O mapa exige ACL de leitura ou escrita. Administradores têm acesso completo ao mapa e ao arquivo.
- `POST cpes/:id/actions/:action` aceita `summon` e `reboot`. Exige PRD, NBI configurada, administrador ou perfil Redes e CPE ativa com SN único. Gerência sem administração e Atendimento ficam bloqueados.
- `:id` na ficha é o SN codificado na URL. `history` reúne trocas de login, `timeline` agrega eventos e `traffic` retorna amostras e deltas por interface usados também no arquivo.

## Ações NBI

`summon` envia `refreshObject` na raiz e `reboot` solicita reinicialização. Cada ação faz um único POST com `connection_request`. A resposta do Analytics inclui `action`, `status`, `accepted` e `taskId` quando disponível.

| HTTP do Analytics | `status` | Interpretação |
|---|---|---|
| 200 | `completed` | NBI respondeu 200 com ID. A ficha relê os dados após atualização. Verifique separadamente o retorno da CPE após reboot. |
| 202 | `queued` | NBI respondeu 202 com ID sem indicar falha. Aguardar o contato da CPE. |
| 504 | `unknown` | Tempo esgotado, conexão interrompida ou resposta inconclusiva. `accepted` é nulo. Conferir no GenieACS antes de qualquer nova ação. |
| 4xx ou 503 local, 502 para falha NBI | `failed` | Validação local impediu o envio ou a NBI recusou a tarefa (`accepted=false`). Em `202 Task faulted`, a NBI aceitou a tarefa e reportou falha de execução (`accepted=true`). |

A [API do GenieACS](https://docs.genieacs.com/en/latest/api-reference.html#post-devices-device-id-tasks-connection-request) retorna a tarefa com `_id`. Na [implementação 1.2.13](https://github.com/genieacs/genieacs/blob/v1.2.13/lib/nbi.ts#L294-L391), o parâmetro `timeout` limita a espera pelo início da sessão. O Analytics usa 10 s para essa etapa, 180 s para a resposta completa (incluindo espera pelo bloqueio e até 120 s pelo fim da sessão) e 210 s no proxy das ações. Outros endpoints mantêm 60 s no proxy.

Se a resposta do Analytics se perder, trate o resultado como indeterminado. Não repita automaticamente o POST. Confira tarefas, falhas e último contato pelo ID da tarefa ou pelo equipamento e horário. A leitura periódica da ficha não dispara comandos.

## Gerenciamento e auditoria

A consulta operacional exige sessão de administrador ou perfil Redes. Em QA a escrita retorna 403. Em PRD a NBI deve corresponder ao MongoDB principal configurado. Conexões alternativas ficam sem ações remotas. A API determina usuário, papel, perfil e origem da autenticação pela sessão e pelo cadastro.

- `GET inventory/tasks` e `GET inventory/faults` aceitam `sn`, `search`, `type`, `days` (mais de 1, 7 ou 30 dias), `sort` (date, serial, manufacturer, model, type), `order` (asc, desc), `page` e `limit` (até 50). Em tarefas, `status` aceita queued, failed ou expired. Os itens incluem `action`, `revision`, referências da tarefa e falha, origem e até 50 parâmetros sanitizados.
- `GET cpes/:id/operations?page=1` devolve 25 tentativas por página em ordem decrescente. Use `pending=1` para a fila de solicitações, envios, tarefas enfileiradas e resultados indeterminados. A interface operacional não edita nem remove auditoria.
- Cada POST requer JSON com `operationId` aleatório de 32 caracteres hexadecimais minúsculos e `confirm` igual à ação exata. Para gerir tarefas ou falhas, inclua também o `id` e a `revision` da linha consultada. O backend aceita um único destino e confere novamente a identidade, a situação e o vínculo da tarefa. A seleção múltipla envia até cinco requisições sequenciais após confirmação e para na primeira falha ou incerteza. Não há exclusão por filtro.
- Confirmação inválida retorna 400, acesso negado 403 e conflito ou chave duplicada 409. Um 409 de duplicidade não altera o resultado do primeiro pedido. Auditoria inicial indisponível bloqueia o envio. A resposta de um envio inclui o identificador local.

| POST do Analytics | [Operação oficial da NBI](https://docs.genieacs.com/en/latest/api-reference.html) | Resultado esperado |
|---|---|---|
| `inventory/tasks/actions/cancel` | `DELETE /tasks/<id>` | 200, `cancelled` para uma tarefa pendente |
| `inventory/tasks/actions/retry` | `POST /tasks/<id>/retry` | 202, `queued` para nova tentativa no próximo contato |
| `inventory/faults/actions/clear` | `DELETE /faults/<id>` | 200, `completed` para a limpeza |

**Atenção.** Na [implementação do GenieACS 1.2.13](https://github.com/genieacs/genieacs/blob/v1.2.13/lib/api-functions.ts#L374-L385), limpar uma falha do canal `task_<id>` também exclui a tarefa correspondente. Use reprocessamento para preservar a tarefa e tentar novamente. A limpeza não comprova a execução do comando original.

## Painel, cadastro e sessões

Gerência e Redes podem consultar o painel, o catálogo e as sessões. A edição do catálogo exige Redes ou administração. As políticas de backup e a matriz de recomendações exigem administração.

- `GET dashboard?dimension=manufacturer&selection=...` aceita `manufacturer`, `model`, `brand`, `commercialModel`, `platform`, `groups` e `labels`. Omita `selection` para consultar todo o parque. `inventory` é o total único e `total` é o recorte. `stability`, `online`, `recurring` e `compliance` retornam `result`, `evaluated`, `percent` e `coverage`. Percentuais sem denominador retornam `null`. `geography` exige leitura do mapa.
- `GET inventory/devices` aceita os mesmos parâmetros. `options` traz contagens globais. Relatórios de dispositivos aceitam esses campos em `fields` e `groupBy`. A prévia retorna `uniqueDevices` e `overlap`. O CSV informa `X-Unique-Devices` e `X-Overlapping-Groups`. A agregação precede o limite de saída.
- `GET equipment-catalog?search=SN` retorna a revisão, modelos, grupos, tags, exceções, identificações observadas e até 50 equipamentos por busca de serial. `GET equipment-catalog/history?before=REV` retorna até 50 alterações anteriores, com autor, hora e valores. Não há rota para alterar o histórico.
- `POST equipment-catalog/preview` recebe `kind` (`models`, `groups`, `labels` ou `overrides`), `revision`, `id`, `value` e `remove`. O ID de uma exceção é o serial. Use um identificador local único nos demais cadastros. Cada regra de `value.rules` aceita `manufacturer`, `productClass`, `oui`, `modelName`, `hardware` e `evidence`. Consulte `affected`, `breakdown` e `conflicts`. Reenvie o mesmo corpo por `PUT equipment-catalog` com `confirm: true` e o `token` da prévia. Divergências exigem nova prévia.
- `GET sessions` retorna usuário, fonte, perfil, quantidade de sessões, início e última requisição. O relógio de atividade inclui atualização automática da página.
- `GET admin/backups` retorna `timezone`, `policies`, `available` e `results`. `PUT admin/backups` recebe `policies` para `postgresql` e `mongodb`. Campos por banco incluem `frequency` (`disabled`, `daily` ou `weekly` aos domingos), `time` em HH:mm, `directory` em `/backups`, `retentionDays` de 1 a 3650, `recipient` (chave pública age) e `armed`. Ativação exige `confirm: true` no corpo e chave válida. QA bloqueia a ativação e a execução.
- `GET admin/backups/files?directory=/backups` lista diretórios e arquivos sem seguir links. `POST admin/backups/:engine/run` exige `confirm` igual ao banco e retorna 202 após registrar o início. Consulte `results` para distinguir conclusão, interrupção, falha ou erro de retenção.
- `POST admin/users` e `PATCH admin/users/:username` aceitam `group` entre `admin`, `redes`, `gerente` e `atendimento`. `GET/PUT admin/groups` gerencia o vetor `external` de vínculos opcionais para redes e gerente com `confirm: true`. O grupo efetivo consta em `auth/session`.
- `PUT admin/acl/map/groups/:group` requer `canRead`, `canWrite` e `confirm: true`. `PUT admin/acl/map/:username` aceita exceção local ou `inherit: true`. Atendimento continua sem mapa.
- `PUT profile/cpe-tabs` grava `order` com IDs únicos. `GET profile/cpe-list` inclui `tabs`. `GET virtual-parameters/:id` devolve o código somente para Redes e administração, com limite de 128 mil caracteres e ocultação de linhas com indícios de credenciais.
- `PUT admin/firmware-recommendations` recebe `recommendations` com `manufacturer`, `model`, `hardware` e `version`. O relatório de conformidade inclui `evaluated` por revisão.

## Rotas

| Método | Caminho relativo | Implementação |
|---|---|---|
| GET | `dashboard` | `server.mjs` |
| GET | `sessions` | `auth.mjs` e `server.mjs` |
| GET, PUT | `admin/backups` | `backups.mjs` |
| GET | `admin/backups/files` | `backups.mjs` |
| POST | `admin/backups/:engine/run` | `backups.mjs` |
| GET, PUT | `admin/groups` | `server.mjs` |
| PUT | `admin/acl/map/groups/:group` | `server.mjs` |
| PUT | `profile/cpe-tabs` | `server.mjs` |
| GET | `virtual-parameters/:id` | `server.mjs` |
| GET | `equipment-catalog` | `equipment-catalog.mjs` |
| PUT | `equipment-catalog` | `equipment-catalog.mjs` |
| POST | `equipment-catalog/preview` | `equipment-catalog.mjs` |
| GET | `equipment-catalog/history` | `equipment-catalog.mjs` |
| GET | `admin/about` | `server.mjs` |
| GET | `admin/acl/map` | `server.mjs` |
| PUT | `admin/acl/map/:username` | `server.mjs` |
| GET | `admin/connections` | `server.mjs` |
| POST | `admin/connections` | `server.mjs` |
| DELETE | `admin/connections/:id` | `server.mjs` |
| PUT | `admin/connections/:id` | `server.mjs` |
| POST | `admin/connections/:id/activate` | `server.mjs` |
| POST | `admin/connections/test` | `server.mjs` |
| GET | `admin/firmware-recommendations` | `server.mjs` |
| PUT | `admin/firmware-recommendations` | `server.mjs` |
| POST | `admin/locations/apply` | `address-import.mjs` |
| POST | `admin/locations/preview` | `address-import.mjs` |
| GET | `admin/services` | `server.mjs` |
| GET | `admin/settings` | `server.mjs` |
| PUT | `admin/settings` | `server.mjs` |
| GET | `admin/users` | `server.mjs` |
| POST | `admin/users` | `server.mjs` |
| PATCH | `admin/users/:username` | `server.mjs` |
| PUT | `admin/users/:username/device-profile` | `device-archive.mjs` |
| POST | `admin/users/:username/reset-password` | `server.mjs` |
| GET | `atendimento/cpes` | `server.mjs` |
| POST | `auth/change-password` | `auth.mjs` |
| POST | `auth/login` | `auth.mjs` |
| POST | `auth/logout` | `auth.mjs` |
| GET | `auth/session` | `auth.mjs` |
| GET | `cpes/:id` | `server.mjs` |
| POST | `cpes/:id/actions/:action` | `nbi-routes.mjs` |
| GET | `cpes/:id/operations` | `nbi-routes.mjs` |
| GET | `inventory/tasks`, `inventory/faults` | `nbi-routes.mjs` |
| POST | `inventory/tasks/actions/:action`, `inventory/faults/actions/clear` | `nbi-routes.mjs` |
| POST | `cpes/:id/archive` | `device-archive.mjs` |
| GET | `cpes/:id/clients` | `clients-route.mjs` |
| GET | `cpes/:id/configuration` | `server.mjs` |
| GET | `cpes/:id/diagnostic` | `server.mjs` |
| GET | `cpes/:id/diff` | `server.mjs` |
| GET | `cpes/:id/history` | `server.mjs` |
| GET | `cpes/:id/ids` | `device-archive.mjs` |
| POST | `cpes/:id/location` | `server.mjs` |
| GET | `cpes/:id/logins` | `server.mjs` |
| GET | `cpes/:id/neighbors` | `server.mjs` |
| GET | `cpes/:id/reboots` | `server.mjs` |
| GET | `cpes/:id/timeline` | `server.mjs` |
| GET | `cpes/:id/traffic` | `server.mjs` |
| GET | `cpes/:id/wifi` | `server.mjs` |
| GET | `cpes/:id/wifi-analysis` | `server.mjs` |
| GET | `cpes/firmware-compliance` | `server.mjs` |
| GET | `cpes/lifecycle-summary` | `server.mjs` |
| GET | `cpes/map/points` | `server.mjs` |
| GET | `cpes/stability-summary` | `server.mjs` |
| GET | `cpes/wifi-summary` | `server.mjs` |
| GET | `data-quality` | `server.mjs` |
| GET | `distribution` | `server.mjs` |
| GET | `health` | `server.mjs` |
| GET | `inventory/:kind` | `server.mjs` |
| GET | `inventory/device-facets` | `server.mjs` |
| GET | `inventory/devices/serial-summary` | `server.mjs` |
| GET | `manufacturers/:manufacturer/models` | `server.mjs` |
| GET | `overview` | `server.mjs` |
| GET | `profile/cpe-list` | `server.mjs` |
| PUT | `profile/cpe-list` | `server.mjs` |
| GET | `reports` | `server.mjs` |
| POST | `reports` | `server.mjs` |
| DELETE | `reports/:id` | `server.mjs` |
| GET | `reports/catalog` | `server.mjs` |
| POST | `reports/export.csv` | `server.mjs` |
| POST | `reports/preview` | `server.mjs` |
| GET | `settings` | `server.mjs` |
| GET | `system-metrics` | `server.mjs` |

## Arquivamento

cpe_archives contém uma linha por SN com archived_at, archived_by, inventory e views. O JSON guarda a linha da lista e o resultado das guias no momento do arquivamento. Preserva os períodos disponíveis na interface, sujeitos aos limites de cada consulta. Uma falha ao carregar uma guia cancela o arquivamento. As consultas da ficha são sequenciais e não constituem uma transação distribuída com o MongoDB.

A coleta e a importação de endereços ignoram os seriais arquivados. O histórico operacional anterior continua sujeito à retenção original. O arquivo separado permanece sem expurgo automático. O Analytics não exclui o documento do GenieACS nem interrompe a comunicação do equipamento. O indicador de ausência prolongada independe do arquivamento manual.

O bloqueio entre coleta e arquivamento é local ao processo. A implantação prevista possui uma instância de API por banco. Antes de usar múltiplas réplicas, implementar coordenação entre processos. Validar consumo de armazenamento com históricos grandes e definir política de retenção antes da homologação.

Envie `confirm` igual ao SN ao arquivar. Consulte `inventory/devices?archived=1` para recuperar fichas congeladas. Não há restauração pela interface.

## Endereços de instalação · IXC e CSV

A importação fica em **Mapa → Importar endereços** para administradores. A API informa suporte com `addressImport: true` na consulta de pontos. Com uma API anterior, a interface mantém o formulário antigo e exige as coordenadas. A edição individual continua sujeita à permissão de escrita do mapa.

### Arquivo

Use texto UTF-8, até 512 KiB e 500 registros. O separador é ponto e vírgula. O cabeçalho é opcional. Cada linha deve ter duas colunas ou quatro. São aceitas aspas duplas e vírgula decimal. Cada registro deve ocupar uma única linha.

```csv
login;cep;coordenadaX;coordenadaY
cliente01;09626140;-23.65538;-46.57101
cliente02;09626-140;;
```

O exemplo é fictício. Substitua os logins pelos logins PPPoE do inventário de teste. **X é latitude e Y é longitude.** Valores parciais ou fora dos intervalos são recusados. Guarde o CEP como texto para manter zeros à esquerda.

### Configuração no processo do backend

As variáveis abaixo são entradas do servidor. Configure os campos no arquivo protegido de PRD. Mantenha os segredos fora do navegador, dos arquivos de distribuição e do repositório.

| Variável | Uso |
|---|---|
| IXC_URL | Origem HTTPS da instalação, por exemplo https://erp.example.org |
| IXC_TOKEN | Credencial completa do usuário de consulta no formato identificador:token, sem codificação prévia |
| IXC_RESOURCE | Nome do recurso, por padrão radusuarios |
| IXC_FIELD_LOGIN, IXC_FIELD_CEP | Nomes das propriedades no registro. Padrões login e cep |
| IXC_FIELD_LATITUDE, IXC_FIELD_LONGITUDE | Padrões latitude e longitude |
| IXC_FIELD_STREET, IXC_FIELD_COMPLEMENT | Padrões endereco e complemento |
| IXC_FIELD_NEIGHBORHOOD, IXC_FIELD_CITY, IXC_FIELD_STATE | Padrões bairro, cidade_nome e uf. Cidade por extenso e UF de duas letras |
| CEP_LOOKUP_URL | Opcional. URL HTTPS de consulta com o marcador literal {cep}, por exemplo https://geo.example.org/cep/{cep} |

O adaptador faz GET de leitura em /webservice/v1/{recurso} com Basic e o cabeçalho ixcsoft igual a listar. O corpo solicita uma página de 100 registros ordenados por ID. A resposta esperada contém registros e total. Cada confirmação importa apenas a página exibida. Verifique se a versão do [IXC Provedor](https://api-provedor.ixcsoft.com.br/) e o proxy aceitam GET com corpo JSON. O mapeamento usa propriedades simples do mesmo registro. Se a instalação exigir junções entre contratos, clientes e logins, configure uma origem que entregue os dados de instalação consolidados. Não substitua o endereço de instalação pelo de cobrança.

O serviço de CEP recebe somente o CEP no caminho. O retorno deve incluir o mesmo cep e pode incluir street, neighborhood, city, state e location.coordinates com latitude e longitude em graus decimais. O backend também aceita latitude e longitude diretamente na raiz. Consultas repetidas no lote usam cache em memória. Após 20 segundos, o backend deixa de iniciar novas consultas externas de CEP para a prévia. Sem serviço configurado, em caso de falha ou sem posição disponível, o endereço é criado com latitude e longitude nulas. Se houver uma posição anterior da mesma origem, login e CEP, ela é preservada. Uma estimativa de CEP não identifica uma casa.

### Fluxo e integridade

1. POST /analytics/api/admin/locations/preview recebe {"source":"ixc","page":1} ou {"source":"csv","csv":"cliente01;09626140;;"}. O campo opcional replaceSimulated só permite substituir cadastros legacy com complemento iniciado por SIMULADO.
2. Comparar o login com os valores atuais de VirtualParameters.vLoginPPPoE e dos parâmetros Username PPP configurados na projeção do coletor. A leitura usa somente esses campos e o serial do MongoDB. Não consultar o histórico de logins para escolher o alvo. Rejeitar ambiguidades e repetições no mesmo lote.
3. Revisar os registros antes de confirmar. A prévia em memória vale cinco minutos, pertence ao administrador e à conexão consultada e é substituída pela prévia seguinte. Em múltiplas instâncias, as duas requisições precisam chegar ao mesmo processo.
4. POST /analytics/api/admin/locations/apply recebe apenas o token devolvido na prévia. O servidor revalida o vínculo, usa o SN como device_id e grava as linhas prontas em uma transação. Alterações concorrentes no destino invalidam o lote.
5. Em Pendentes de posição, selecione a CPE, complete o endereço e clique no mapa. Salvar troca a origem para manual e impede que a próxima importação sobrescreva o ponto. Confirme também as posições aproximadas. A origem e o autor da última gravação não substituem a trilha de auditoria.

## Leituras da CPE

`GET cpes/:id/diagnostic?view=n1` retorna contato, login, contagens, estado óptico opcional e `wifiAlert`. O alerta vale `null`, `weak-client` ou `possible-repeater`. A hipótese de repetidor exige sinal fraco recente em cliente ativo cujo nome sugere essa função.

`GET cpes/:id` e `GET cpes/:id/diagnostic` retornam `cpu`, `ram`, `sensors`, `uptime` em segundos, `uptimeAt` e `wifiChannels`. Cada leitura inclui o horário disponível no GenieACS. `neighborCount` conta hosts identificados, `activeHosts` indica os ativos e `wifiClientCount` usa clientes observados ou o contador de associações. `null` indica ausência de leitura. `GET cpes/:id/clients` informa `active`, `lastSeen` e `recentlyObserved`. `GET cpes/:id/wifi-analysis` separa `currentChannels`, `channels` históricos e `survey`.

`PUT admin/settings` aceita `opticalEnabled` booleano, inicialmente falso. A omissão preserva a configuração.

`GET dashboard` também retorna `general` para os gráficos e filtros do Dashboard Geral. Os totais gerais usam todos os seriais elegíveis, inclusive quando há um filtro de grupo no Dashboard de KPIs.

`GET cpes/:id/clients` inclui `lan`, `activeHosts` e `wiredHosts`. Registros apenas históricos usam `historical` e não entram nas contagens atuais. As interfaces em `currentChannels` trazem `primary`, `channelsInUse`, `centerChannel`, `frequencyMHz` (canal), `centerMHz` (bloco), `band`, `networks` e `inferredWidth`. A largura inferida requer um bloco contíguo de subcanais. O SSID é lido na consulta da CPE.
