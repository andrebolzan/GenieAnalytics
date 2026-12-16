# GenieACS Analytics — contexto e regras para o Codex

Prevalece sobre a especificação v3 e o plano v0.8 onde houver conflito.

## O que o dono do projeto quer
- Fazer funcionar. Entregar código rodando, não planos nem tutoriais.
- Dashboard separado do GenieACS, que já roda em produção.
- Foco em **CPE**: diagnóstico rápido e visual, no estilo do [GACS-Dashboard](https://github.com/safrinnetwork/GACS-dashboard).
- Disponibilidade dos dados no GenieACS é responsabilidade do dono. Não travar a implementação por isso; o que faltar aparece como "não informado".

## Decisões fechadas
- O MongoDB do GenieACS é **somente leitura**.
- O banco de controle é **PostgreSQL**.
- A chave primária da CPE é o **SN** (`_deviceId._SerialNumber`).
- Dashboard e lista mostram SN, login, IP WAN e demais dados principais.
- A CPE tem guias como no GACS: dados, diagnóstico, histórico, configuração e logins daquele SN.
- O diff compara o MongoDB atual com o que está salvo no PostgreSQL.
- DNS entra no diff (a v3 excluía). Entendimento adotado: segurança de DNS.
- Senhas e segredos nunca são lidos para o diff nem gravados.
- Coleta a cada 50 minutos, sem forçar coleta na CPE.
- Endereço: CEP por consulta, posição confirmada ou ajustada manualmente.

## Estado atual: prévia local v0.10.0 validada

Os arquivos de referência originalmente citados para a v0.9 (`backend/src/cpe.mjs`, `frontend/src/CpePage.tsx` e `instalar-v09.sh`) não existem neste checkout. A branch ativa é `codex/v0.8.0`; as entregas foram adaptadas aos arquivos atuais. Não houve instalação no ACS nem pacote de produção.

No Compose `APP_MODE=development`, o login local é `admin` / `admin`. A sobrescrita de senha fica condicionada ao modo development e não se aplica ao instalador ACS; o build integrado confirmou o login local.

| Arquivo ativo | Responsabilidade |
|---|---|
| `backend/src/server.mjs` | API, leitura segura do MongoDB, coleta e rotas |
| `backend/src/history.mjs` | PostgreSQL, snapshots, histórico, CPU, mapa e ACL |
| `backend/src/control.mjs` | controle PostgreSQL e migração única do controle Mongo legado |
| `frontend/src/CpeWorkspace.tsx` | lista, ficha CPE, guias, mapa e colunas por usuário |
| `Dockerfile.api`, `Dockerfile.frontend`, `nginx/default.conf` | builds/processos separados com proxy same-origin no Compose local |
| `instalar-v09-preview.sh` | instalador de prévia com backup e rollback; não executado contra o ACS |

No Compose local, `ANALYTICS_HISTORY_URL` aponta para PostgreSQL `_dev`; MongoDB operacional local também usa database `_dev`. As conexões operacionais Mongo são read-only. Redis ainda não foi integrado. Coleta configurada em 50 minutos, CPU em 30 dias, lifecycle/login ficam persistidos no PostgreSQL.

**Checkpoint v0.9.1 validado localmente:** build, healthcheck, `admin/admin` development, CPE/Tasks/Clientes/WiFi Analyzer, configuração/histórico, filtros de fabricante, deep links, ACL e lifecycle sintético. Migração inicial passou em PostgreSQL descartável com URI sintética criptografada.

**v0.9.2-preview validada localmente:** construtor read-only de relatórios para 4 catálogos; campos, busca, filtros, ordenação, agrupamento, preview 1.000 linhas, CSV e definições por usuário. Build Docker, smoke HTTP e UI Chromium desktop/mobile passaram. Persistência de relatório usa PostgreSQL. Dados operacionais locais continuam fixture sintética.

**v0.9.3-preview validada localmente:** abandono usa `last_inform`, sem eventos repetidos; retorno encerra estado abandonado; arquivamento ocorre após 30 dias fora do inventário. Dashboard exibe acompanhadas/online/novas/abandonadas/retornadas/arquivadas. Build, API e casos PostgreSQL sintéticos passaram.

**Tag local `v0.9.3-preview` criada em `f0ffdd1`.** Não houve push, pacote ou instalação remota.

**v0.10.0-preview validada localmente:** API Fastify e frontend Nginx/Vite estão em serviços/imagens separados. Build, health, páginas nas duas portas, login/cookie/rota administrativa e renderização Chromium passaram. Não houve push ou teste ACS real.

**Não validado:** MongoDB ACS real, instalação remota, comportamento por modelos/firmwares reais, OUI atualizado, carga >1000 CPEs e coleta real após 50 minutos. Tentativas SSH ao ACS expiraram; nenhum dump real foi carregado. Migração/saneamento/lifecycle foram exercitados somente com dados sintéticos locais.

## Pendente (linha v0.9+)
1. Revisar visual e clareza das guias com operadores e validar paths por fabricante/modelo em ACS de teste autorizado.
2. Confirmar RSSI/OUI por fabricante antes de classificar sinal ou fabricante de cliente.
3. Validar coleta com amostras reais após 50 minutos em ambiente autorizado.
4. Fazer homologação com dados ACS reais e rever RSSI/OUI, ACL por contrato e suporte TR-181 por modelo.
5. Medir ganho de cache numa base representativa antes de integrar Redis; fixture local não justifica cache ainda.
6. Homologar a separação API/frontend no instalador de produção, com proxy/TLS e atualização/rollback independentes.
7. Criar instalador Git com versão/checksum e publicar release somente quando explicitamente solicitado.

## Pontos a conferir
- Em TR-181, `Device.IP.Interface.*` pode trazer IP da LAN como se fosse WAN.
- O campo MAC pode juntar várias interfaces.
- CPE sem SN ou com SN repetido é ignorada e registrada no log.

## Pendente (o dono quer na linha v0.8+)
1. Validar com dados reais de homologação, sem acessar ou escrever no ACS de produção.
2. Revisar visual GACS/NetBox com operadores.
3. Validar mapa/ACL com política real por contrato/residência.
4. Adicionar fontes LLDP/IPv6 ND apenas quando reportadas pelas CPEs.
5. Implementar OUI local atualizado e confirmar unidade de RSSI antes de criar indicadores de sinal.

## Análises sugeridas (ainda não aprovadas)
Quedas em massa, problemas por firmware, Wi-Fi, instabilidade PPPoE, troca de equipamento (mesmo login em SN novo) e ranking de piores CPEs.

## Como trabalhar
- Agrupar alterações pequenas e documentais; não reconstruir o Compose por cada ajuste. Fazer build/teste integrado ao fechar uma entrega funcional.
- Informar o que não foi testado.
- Se o ambiente bloquear o npm, avisar e pedir liberação; não trocar o PostgreSQL por outro banco.
- Não usar a API/NBI do GenieACS. Sem MikroTik, OLT ou PON.
