# Backend e estrutura dos dados

A interface chama /analytics/api/ no mesmo host. Nginx encaminha a requisição para analytics:3080 dentro da rede Docker. DEV e QA 1 usam o mesmo código Node.js e Fastify com volumes independentes. O Nginx de QA 2 entra na rede analytics-qa_default. O endpoint GET /analytics/api/health informa a conectividade, sem atestar a atualidade das leituras.

## Fluxo de coleta

O GenieACS recebe informações das CPEs e mantém os documentos no MongoDB. A aplicação consulta a coleção devices em modo somente leitura. O número de série em _deviceId._SerialNumber identifica a CPE. O _id do MongoDB identifica o documento. Confira a unicidade do serial antes de associar históricos. Os parâmetros de InternetGatewayDevice e Device podem trazer valor em _value e horário em _timestamp. A disponibilidade varia por fabricante.

O backend normaliza as leituras, compara o estado anterior e persiste as diferenças no PostgreSQL. O intervalo configurado é 3.000.000 ms (50 minutos). A leitura não dispara uma consulta TR-069 à CPE. Uma mudança que ocorrer e for revertida entre leituras pode passar despercebida.

## PostgreSQL

| Domínio | Tabelas | Interpretação |
|---|---|---|
| Acesso | app_users, app_acl, cpe_list_profiles | Usuário, perfis de acesso ao mapa e preferências de lista. |
| Controle | app_settings, mongo_connections, app_migrations, saved_reports | Configuração, conexões protegidas, migrações e relatórios. Preserve a chave de configuração com os volumes. |
| Inventário | cpe_current_state, cpe_snapshots, cpe_changes | Estado atual, fotografias e diferenças por sn. Mudanças DNS por 90 dias e demais diferenças por 7 dias por padrão. |
| Identidade | cpe_lifecycle_events, cpe_login_history, cpe_identity_history | Entrada e saída do inventário, logins e identificadores observados. |
| Disponibilidade | cpe_uptime_state, cpe_reboot_events | Queda do uptime e motivo opcional reported_reason. |
| Telemetria | cpe_cpu_samples, cpe_traffic_samples | CPU de 0 a 100 por device_id com amostras por 30 dias. Tráfego por sn, rede, origem, sentido e instante. |
| Rede local | cpe_neighbors, cpe_wifi_clients | Vizinhos e estações associadas com primeira e última observação. |
| Rádio | cpe_wifi_channel_history, cpe_wifi_site_survey_samples | Canal por rádio e tempo observado até last_seen. Redes vizinhas por BSSID, canal, RSSI e horário. |
| Arquivo | cpe_archives | Ficha e linha de inventário congeladas pelo SN com autoria e horário. |
| Geografia | cpe_locations | Um registro por device_id associado ao serial, com CEP, endereço, coordenadas, autor e horário. |

O esquema é inicializado por backend/src/history.mjs. O arquivo control.mjs trata controle e persistência, auth.mjs trata sessões e server.mjs reúne rotas e inicialização. Consulte a pasta docs da cópia empacotada para as referências geradas ESQUEMA.md e API.md. As definições são extraídas do código e não representam inspeção do banco em execução.

## Mudança de esquema

Atualize as instruções de criação e a migração para bases existentes, confira os índices e teste o histórico com registros antigos. Execute npm test em validation/v02 para verificar PostgreSQL em memória. Antes de atualizar um ambiente com dados, valide a restauração de uma cópia e confira duas inicializações. O pacote de desenvolvimento não substitui um backup.

O arquivo scripts/dev-history-60d.sql é uma ferramenta opcional para gerar histórico de demonstração em uma cópia descartável. Não é uma migração nem faz parte da inicialização. DEV e QA 1 usam os mesmos nomes internos de banco e usuário. Confira o destino e o backup antes de executar qualquer SQL manual.

## Endereços e relações

A matriz de [relações por chave](../../../UIREG.html#relacoes) registra as chaves primárias, as restrições de unicidade, a cardinalidade e o comportamento em atualizações. A [importação de endereços](ENDERECOS.md) usa o login atual para resolver o SN. A chave de cpe_locations permanece device_id. A coluna import_login documenta o vínculo da carga, sem impor unicidade ou referência ao histórico.
