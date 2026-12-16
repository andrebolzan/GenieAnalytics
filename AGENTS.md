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

## Estado atual: v0.9.0
Base: v0.7.0. **Não inclui as alterações feitas pelo Codex depois dela** (guias, navegação, mapa por CEP, dados no MongoDB de controle). Comparar antes de sobrescrever.

| Arquivo | Conteúdo |
|---|---|
| `backend/src/cpe.mjs` | coletor, tabelas, diff e rotas |
| `frontend/src/CpePage.tsx` | dashboard, lista e ficha da CPE |
| `instalar-v09.sh` | instalação, incluindo o driver `pg` |

Variáveis: `DATABASE_URL`, `CPE_DNS_ALLOWED`, `CPE_COLLECT_MINUTES`, `CPE_ONLINE_MINUTES`.

Retenção: DNS 90 dias, demais alterações 7 dias, amostras 30 dias; logins e eventos de vida permanecem.

**Não testado:** build do frontend, PostgreSQL, MongoDB real e instalador. Só houve checagem de sintaxe (e teste do diff de DNS na v0.8, antes da troca de banco).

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
