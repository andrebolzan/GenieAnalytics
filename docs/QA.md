# QA local

QA é secundário e serve para compilar e validar o código com testes unitários e simulações em [127.0.0.1:3082](http://127.0.0.1:3082/analytics/). Use o Compose a partir da raiz. Após alterações, repita o build.

```sh
docker compose -f docker-compose.qa.yml up -d --build --wait
docker compose -f docker-compose.qa.yml ps
curl -fsS http://127.0.0.1:3082/analytics/api/health
sh test/qa.sh
```

Para pausar e retomar, use `docker compose -f docker-compose.qa.yml stop` e depois o comando de inicialização. Preserve os volumes. Não use `down -v`.

| Origem | Usuário | Senha local | Acesso |
|---|---|---|---|
| Analytics | admin | Analytics-QA-123 | Administração |
| Analytics | user | Atendimento-QA-123 | Atendimento |
| GenieACS | operador | Genie-QA-123 | Atendimento |

As duas contas Analytics são reaplicadas quando a API de QA inicia. A conta GenieACS é sintética. O script de inicialização do MongoDB cria a base apenas no primeiro uso do volume. A API usa `analytics_ro` com permissão de leitura.

## Isolamento

Só o Nginx publica uma porta, em loopback. A API e os bancos usam a rede interna `genieanalytics-qa_default`. A API aceita apenas a origem MongoDB `mongo:27017/genieacs_qa` e o PostgreSQL `history-db/genieanalytics_history_qa`. A configuração recusa NBI e fontes legadas. As ações remotas ficam bloqueadas inclusive para administradores. Não injete conexões reais, dumps, tokens IXC ou credenciais de produção. O navegador pode buscar tiles públicos e CEP. O teste Chromium bloqueia requisições externas.

## Validação

A suíte verifica o denominador de estabilidade, RSSI, sobreposição, ausência de amostras e comparação de revisões. O teste de navegador associa temporariamente um modelo a 80 seriais sintéticos, compara painel, inventário e relatório e confirma a remoção da associação. A auditoria de QA permanece. PostgreSQL em memória cobre conflitos, exceções individuais, perfis e prévias desatualizadas. Os testes HTTP salvam e restauram políticas sintéticas sem executar backups. O teste de distribuição verifica colisão de esquema e preservação das duas auditorias no rollback.

O script de testes compila e inicia QA, executa testes unitários, valida HTTP e sessões, renderiza componentes e verifica migração, retenção, importação e arquivamento em PostgreSQL em memória. Por fim, Chromium acessa o Nginx de QA. Somente as imagens de teste incluem os instrumentos de validação. As dependências de build exigem acesso aos registros Docker, npm e Alpine.

A API de QA recusa as duas ações NBI. Os testes do backend simulam as respostas da NBI e contam os envios. No Chromium, apenas a página de teste recebe respostas simuladas para verificar os quatro estados e a perda de conexão. A suíte usa documentos sintéticos em memória para as consultas MongoDB e simula a NBI com PostgreSQL em memória para testar autorização, confirmação, duplicidade, cancelamento, reprocessamento, limpeza, falha e timeout. O teste do instalador verifica a permanência da auditoria no PostgreSQL 16 após rollback. Esses testes não comprovam operação em PRD.

A carga inicial tem 100 seriais, 80 online, 20 offline e um sem Inform há mais de sete dias. As datas são sintéticas. Consulte `collection` no health para verificar a última coleta. Testes que dependem do inventário original exigem que seus seriais estejam ativos no inventário.

Para simular 60 dias de telemetria uma única vez após a primeira coleta, use o comando abaixo. Ele confere o nome da base e o conjunto sintético antes de inserir dados. A presença do esquema `qa_sim60` impede a repetição.

```sh
docker compose -f docker-compose.qa.yml exec -T history-db psql -U analytics_history -d genieanalytics_history_qa < deploy/qa/history.sql
```

Os volumes do projeto `genieanalytics-qa` são `history_data`, `mongo_data` e `mongo_config`. O único bind de inicialização é `deploy/qa/init-mongo.js`, somente leitura. O código é incorporado às imagens.
