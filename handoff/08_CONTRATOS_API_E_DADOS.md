# 08 - Contratos de API e dados

Inventário estático dos registros explícitos em [server.mjs](../backend/src/server.mjs) e de `installAuth(app)` em [auth.mjs](../backend/src/auth.mjs). Os caminhos abaixo são relativos a `/analytics/api`. A última coluna indica campos do corpo JSON, salvo indicação de query. O traço indica ausência de campos adicionais.

## Sessão e disponibilidade

O hook global dispensa sessão prévia nas quatro primeiras rotas. As demais exigem sessão.

| Método e caminho | Entrada |
| --- | --- |
| `GET /health` | — |
| `POST /auth/login` | username, password |
| `GET /auth/session` | — |
| `POST /auth/logout` | — |
| `POST /auth/change-password` | password, currentPassword (dispensado na troca obrigatória) |

## Inventário e painéis

| Método e caminho | Entrada |
| --- | --- |
| `GET /inventory/:kind` | Query page, limit, search, manufacturer, model |
| `GET /inventory/device-facets` | — |
| `GET /profile/cpe-list` | — |
| `PUT /profile/cpe-list` | columns |
| `GET /settings` | — |
| `GET /overview` | — |
| `GET /system-metrics` | — |
| `GET /distribution` | — |
| `GET /manufacturers/:manufacturer/models` | — |
| `GET /data-quality` | — |
| `GET /cpes/lifecycle-summary` | — |
| `GET /cpes/stability-summary` | — |
| `GET /cpes/wifi-summary` | — |
| `GET /cpes/firmware-compliance` | — |

Use `devices` em `:kind` para listar CPEs. Outras opções são `tasks`, `faults` e `virtualParameters`. A página inicial é 1 e o limite padrão é 25 (1–50). A busca usa `search` (até 80 caracteres). Fabricante e modelo aceitam até 120 caracteres cada. A resposta inclui `items`, `total`, `pages`, `page` e `limit`.

O painel combina overview e resumos específicos. As métricas de sistema descrevem o host e o processo Analytics.

## Ficha e mapa

Em `/cpes/:id`, o identificador é o serial da CPE (`_deviceId._SerialNumber`), aparado e limitado a 160 caracteres. O mapa exige permissão de leitura para pontos e de escrita para localização, com acesso administrativo direto.

| Método e caminho | Entrada |
| --- | --- |
| `GET /cpes/:id` | — |
| `GET /cpes/:id/diff` | — |
| `GET /cpes/:id/configuration` | — |
| `GET /cpes/:id/diagnostic` | — |
| `GET /cpes/:id/history` | — |
| `GET /cpes/:id/timeline` | — |
| `GET /cpes/:id/reboots` | — |
| `GET /cpes/:id/logins` | — |
| `GET /cpes/:id/clients` | — |
| `GET /cpes/:id/neighbors` | — |
| `GET /cpes/:id/wifi` | — |
| `GET /cpes/:id/wifi-analysis` | — |
| `GET /cpes/map/points` | — |
| `POST /cpes/:id/location` | cep, state, latitude, longitude, street, complement, neighborhood, city |

A localização exige CEP com oito dígitos, UF de duas letras e coordenadas nos intervalos ±90 e ±180. O salvamento pode retornar 404 para serial ausente no inventário e 409 para duplicado.

## Relatórios

| Método e caminho | Entrada |
| --- | --- |
| `GET /reports/catalog` | — |
| `GET /reports` | — |
| `POST /reports/preview` | Definição diretamente no corpo |
| `POST /reports` | name, definition |
| `DELETE /reports/:id` | — |
| `POST /reports/export.csv` | Definição diretamente no corpo |

A definição recebe `dataset`, `fields` (1–10 campos do catálogo), `sortBy`, `direction` (asc ou desc), `groupBy`, `limit` (1–1000, padrão 200) e `filters`. Os filtros incluem `search` e, para devices, `manufacturer`, `model` e `lastInformDays` (1–3650).

## Administração

Todas as rotas deste grupo usam `adminOnly`.

| Método e caminho | Entrada |
| --- | --- |
| `GET /admin/users` | — |
| `POST /admin/users` | username, password, role |
| `PATCH /admin/users/:username` | active, role |
| `POST /admin/users/:username/reset-password` | password |
| `GET /admin/acl/map` | — |
| `PUT /admin/acl/map/:username` | canWrite, canRead (escrita implica leitura) |
| `GET /admin/about` | — |
| `GET /admin/settings` | — |
| `PUT /admin/settings` | refreshSeconds, siteName, timezone |
| `GET /admin/firmware-recommendations` | — |
| `PUT /admin/firmware-recommendations` | recommendations (até 2000 itens com manufacturer, model e version, sem repetir fabricante/modelo) |
| `GET /admin/connections` | — |
| `POST /admin/connections/test` | uri, database |
| `POST /admin/connections` | name, uri, database |
| `PUT /admin/connections/:id` | name, database, uri |
| `POST /admin/connections/:id/activate` | — |
| `DELETE /admin/connections/:id` | — |

## Persistência e interpretação

O [histórico](../backend/src/history.mjs) grava campos sanitizados em `cpe_snapshots.fields` (JSONB) e mudanças em `cpe_changes` no PostgreSQL. A guia history mostra ciclo de vida. A timeline reúne também alterações de parâmetros, canais e reboots em sete dias.

O coletor grava segundos em `cpe_uptime_state.uptime_seconds` (BIGINT não negativo). Uma queda de pelo menos 120 segundos entre amostras recentes do mesmo caminho permite inferir reboot. A causa permanece desconhecida. A estabilidade agrega uptime médio e reboots. A conformidade compara versões com recomendações cadastradas por fabricante e modelo.
