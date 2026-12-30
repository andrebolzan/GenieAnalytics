# GenieAnalytics

Painel de inventário, diagnóstico e histórico de CPEs do GenieACS. A ficha por número de série reúne telemetria, clientes, canais Wi-Fi, alterações e logins. O mapa integra endereços por CSV ou IXC.

PRD é a referência funcional. QA usa apenas dados sintéticos. A correção de ações NBI aguarda validação em PRD nos equipamentos expressamente autorizados. Para atualizar o Analytics, prepare as imagens fora de PRD conforme o [procedimento de publicação](docs/DEPLOY.md).

## Tarefas, falhas e auditoria NBI

Administradores e Redes podem pesquisar tarefas e falhas por equipamento, consultar parâmetros sanitizados e acompanhar a fila e o histórico na aba **Operações** da ficha. A confirmação abrange até cinco itens da mesma ação. Cancelar remove uma tarefa pendente. Reprocessar libera uma tarefa com falha para o próximo contato. Limpar uma falha também pode excluir a tarefa vinculada.

A candidata 0.21.0-rc.4 registra cada tentativa no PostgreSQL antes do envio pela NBI. A migração aditiva `nbi-operations-v1` e a implantação aguardam autorização de PRD. QA usa dados sintéticos e bloqueia comandos reais. Um resultado indeterminado exige conferência no GenieACS antes de repetir a operação.

## Execução local

Use Git e Docker com Compose v2 e BuildKit. No diretório do repositório, execute

```sh
docker compose -f docker-compose.qa.yml up -d --build --wait
```

Abra [QA local](http://127.0.0.1:3082/analytics/). Selecione Analytics e entre com `admin` e `Analytics-QA-123`. São credenciais públicas e exclusivas da demonstração local. A primeira coleta começa cerca de dez segundos depois da inicialização da API.

Execute `sh test/qa.sh` para validar QA. A suíte utiliza containers temporários e o Compose local. Não instale dependências no host.

## Referência

- [QA, dados sintéticos e testes](docs/QA.md)
- [Arquitetura, coleta e bancos](docs/ARCHITECTURE.md)
- [API, permissões, importação e arquivo](docs/API.md)
- [Instalação, atualização e rollback](docs/DEPLOY.md)
- [Pendências de homologação](docs/ROADMAP.md)
- [Mudanças](CHANGELOG.md) e [regras do repositório](AGENTS.md)

A única branch de trabalho é `main`. O instalador é exclusivo de PRD. A versão candidata é 0.21.0-rc.4. Use o hash Git para identificar o código exato.
