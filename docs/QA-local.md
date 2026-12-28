# Regressão funcional DEV

## Reprodução

Use uma VM DEV descartável, sem saída de rede, de usuário único e sem privilégios de root. O PostgreSQL usa trust e o MongoDB dispensa autenticação, ambos em loopback. O lançador cria um namespace de rede Linux exclusivo com apenas loopback. Se o kernel negar a criação, a execução termina antes dos bancos.

Pré-requisitos locais incluem Node 22.13+, Git, Bash, Python 3, unshare com namespaces de usuário e rede habilitados, sha256sum, which, mongod, initdb, postgres, createdb e chromium com sandbox no PATH. Disponibilize as dependências do backend, playwright-core compatível em backend/node_modules e frontend/dist da revisão avaliada. Não há instalação ou build automático. Execute na raiz em Bash, sem tracing. O par sintético admin/admin é definido dentro do namespace. O script também procura binários PostgreSQL via pg_config --bindir.

```bash
backend/scripts/qa-local.sh
```

O código zero exige todos os cenários da execução. Qualquer falha interrompe os seguintes com código diferente de zero. O relatório inclui revisão base, hashes de fontes e índice do frontend, contagens, respostas HTTP e etapas. Preserve o relatório fora do versionamento. Repita o comando para uma segunda execução limpa.

Não se lê .env. O bootstrap do PostgreSQL vazio exige pelo menos 12 caracteres e marca troca obrigatória. Antes da ativação, um processo deve terminar com código 1 e a mensagem específica de bootstrap para senha curta, sem criar usuários mesmo com a substituição DEV definida. A primeira API ativa recebe uma senha inicial aleatória e deve exigir troca no login e devolver 403 para overview com o cookie emitido. A segunda recebe apenas a substituição exclusiva de development via ANALYTICS_DEV_ADMIN_PASSWORD. A terceira e a quarta iniciam sem ambas. O teste não valida uma senha inicial de .env existente.

A suíte cria diretório privado backend/.qa-*, portas efêmeras em 127.0.0.1 e bases qa_dev próprias. Não aceita URLs externas. A API serve o frontend estático em /analytics/. Cada inicialização da API aguarda o log de conclusão da coleta. Limites de 120 s por serviço, 45 s para initdb e createdb, 35 s por chamada HTTP, 20 s por ação da página e 10 s para encerramento antes de SIGKILL. A limpeza atua nos filhos e diretório desta execução.

| Cenário | Resultado exigido |
|---|---|
| Saúde | GET /analytics/api/health 200 e ambos conectados. 503 com cada banco parado separadamente |
| Autenticação | 401 sem sessão e com senha incorreta, cookie HTTP local, papel admin, logout invalida o cookie |
| Dashboard | overview com 100 dispositivos, lifecycle-summary com 80 online e um abandono |
| Inventário | duas páginas de 50, seriais únicos, busca por cpe-demo-001, filtros com 20 e zero resultados |
| Ficha | cpes/cpe-demo-001 com amostra CPU 37 e análise Wi-Fi com canal 11 a -53 dBm |
| Chromium | login, recarga, cores GACS e NetBox, inventário, resumo, CPU, legenda e curva no canvas, saída |
| Reinício | Reiniciar MongoDB e API e repetir HTTP e Chromium. Depois reiniciar PostgreSQL e API e repetir HTTP. Em ambas as retomadas comparar datas do administrador e observed_at das 20 offline, exigir um único abandoned para cpe-demo-100 |

## Diagnóstico e evidências locais

A tarefa 14 (8d0c755) exercita API simulada em frontend/qa. A revisão 21 (0452928) não traz alterações em backend, frontend, docs ou scripts da raiz. A área de deploy ficou fora da análise. O handoff codex registra ausência de Node/npm no ambiente anterior e falta de smoke real. Esses dados não estabelecem a causa histórica da não ativação. O caminho de ativação da tarefa 21 depende de infraestrutura fora do escopo autorizado. Em backend/src/server.mjs, o bootstrap só recebe senhas de pelo menos 12 caracteres. Em backend/src/control.mjs, initializeControlStore interrompe a partida sem usuário inicial antes que server.mjs aplique a senha DEV. Isso explica a falha esperada com apenas admin/admin em banco vazio. Falta reproduzir essa hipótese no Debian 13. A coleta agendada começa dez segundos após a inicialização, portanto a saúde da API por si só não comprova a carga.

Na base 1e961bc com alterações locais, a pré-verificação falhou por ausência de mongod, initdb, postgres, createdb, chromium e playwright-core. O kernel também recusou a criação do namespace de rede (Operation not permitted). Nenhum cenário funcional foi executado. Os testes locais passaram com 38 casos no backend e 12 no frontend. A injeção Fastify verifica rejeição de login incompleto sem cookie. As verificações de seriais ausentes e repetidos usam dados sintéticos. Respostas HTTP simuladas verificam se a suíte rejeita sessão inválida, cookie emitido em login negado e cookie ausente, repetido ou incompatível com HTTP DEV. Esses testes não exercitam bancos. Consulte o [registro sanitizado da pré-verificação](QA-preflight.txt). O código 1 indica bloqueio antes da inicialização. Não há relatório de sucesso E2E.

```bash
node --test backend/test/*.test.mjs
node --experimental-strip-types --test frontend/qa/*.test.mjs
```

Permanecem pendentes a execução funcional completa, a repetição limpa e a homologação da instalação Debian 13 em VM isolada. Este roteiro não executa instaladores e não concede aceite.
