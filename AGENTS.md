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

## Estado atual: prévia local v0.9.0

Os arquivos de referência originalmente citados para a v0.9 (`backend/src/cpe.mjs`, `frontend/src/CpePage.tsx` e `instalar-v09.sh`) não existem neste checkout. A branch ativa é `codex/v0.8.0`; os requisitos desta instrução foram adaptados aos arquivos atuais e estão implementados como prévia local `0.9.0-preview`. Não houve instalação no ACS nem pacote de produção.

| Arquivo ativo | Responsabilidade |
|---|---|
| `backend/src/server.mjs` | API, leitura segura do MongoDB, coleta e rotas |
| `backend/src/history.mjs` | PostgreSQL, snapshots, histórico, CPU, mapa e ACL |
| `backend/src/control.mjs` | controle PostgreSQL e migração única do controle Mongo legado |
| `frontend/src/CpeWorkspace.tsx` | lista, ficha CPE, guias, mapa e colunas por usuário |
| `instalar-v08-preview.sh` | instalador anterior; precisa ser atualizado antes de qualquer pacote v0.9 |

No Compose local, `ANALYTICS_HISTORY_URL` aponta para PostgreSQL `_dev`; MongoDB operacional local também usa database `_dev`. As conexões operacionais Mongo são read-only. Redis ainda não foi integrado. Coleta configurada em 50 minutos, CPU em 30 dias, lifecycle/login ficam persistidos no PostgreSQL.

**Validado localmente:** build Docker com TypeScript/Vite, healthcheck, login/admin/viewer, CRUD de usuários/configuração/conexão, lista por SN, detalhe, guias de diff/histórico/logins/vizinhos/Wi-Fi, snapshots sem paths/valores de senha, ACL do mapa e ciclo de ausência/retorno usando fixtures locais.

**Não validado:** MongoDB ACS real, instalação remota, comportamento por modelos/firmwares reais, pacote v0.9 e instalador atualizado. A revisão detalhada da migração e allowlist deve ocorrer antes de instalação ACS.

## Pendente (linha v0.9+)
1. Revisar visual e clareza das guias com operadores.
2. Validar cobertura dos paths por fabricante/modelo em fixtures e ACS de teste autorizado.
3. Confirmar RSSI/unidades antes de indicadores visuais de sinal.
4. Fazer revisão de segurança do fluxo de migração e snapshots antes do ACS remoto.
5. Gerar pacote versionável e instalador v0.9 com rollback, depois da validação local completa.
6. Redis, separação física de API/frontend, instalador via Git e documentação final permanecem no roadmap de fechamento v0.6/v1.0 conforme plano consolidado.

## Pontos a conferir
- Em TR-181, `Device.IP.Interface.*` pode trazer IP da LAN como se fosse WAN.
- O campo MAC pode juntar várias interfaces.
- CPE sem SN ou com SN repetido é ignorada e registrada no log.

## Pendente (o dono quer na linha v0.8+)
1. Fazer build e teste real da v0.9.0 e corrigir o que falhar.
2. Visual no estilo do GACS.
3. Mapa geral com várias CPEs e ACL.
4. Neighbors.
5. Sinal Wi-Fi.
6. Migrar login e usuários do painel para PostgreSQL.

## Análises sugeridas (ainda não aprovadas)
Quedas em massa, problemas por firmware, Wi-Fi, instabilidade PPPoE, troca de equipamento (mesmo login em SN novo) e ranking de piores CPEs.

## Como trabalhar
- Uma entrega por vez, terminando com build e teste executados.
- Informar o que não foi testado.
- Se o ambiente bloquear o npm, avisar e pedir liberação; não trocar o PostgreSQL por outro banco.
- Não usar a API/NBI do GenieACS. Sem MikroTik, OLT ou PON.
