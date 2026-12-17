# 02 - Estado atual em 16/12/2026

## Implementado em código

- Fastify consulta o inventário MongoDB. O coletor grava histórico no PostgreSQL por número de série e ignora seriais ausentes ou duplicados.
- A ficha React reúne diagnóstico, CPU, Wi-Fi Analyzer, clientes, vizinhos observados, logins, configuração e ciclo de vida. O cálculo de abandono considera o último Inform.
- GA-003 e GA-006 estão implementados em código, sem validação em runtime. Em [history.mjs](../backend/src/history.mjs), o coletor normaliza uptime em segundos e registra quedas. A [ficha](../frontend/src/CpeWorkspace.tsx) apresenta reboots e timeline em guias próprias.
- O painel agrega ciclo de vida, estabilidade, sinal Wi-Fi e conformidade de firmware. Há relatórios, preferências de colunas, temas, sessões e permissões de mapa por usuário.

Os [contratos](08_CONTRATOS_API_E_DADOS.md) detalham as entradas da API. O [backlog](04_BACKLOG_PRIORIZADO.md) distingue as lacunas de implementação dos testes pendentes.

## Validado em ambiente/runtime

Sem logs de build ou execução associados a esta revisão. Permanecem sem comprovação a instalação, a integração com os bancos, a sessão, as permissões e a navegação nos três temas. Ver [estado da implementação](codex/ESTADO_IMPLEMENTACAO.md).

## Aprovado pelo operador

Sem aceite registrado para esta revisão. Registrar versão, cenário demonstrado, data e decisão do operador.
