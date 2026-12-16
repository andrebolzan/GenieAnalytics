# Testes e verificações realizados pelo Codex

**Escopo temporal:** inspeção de handoff em 16/12/2026. Não foram executados testes de produto.

| Comando/verificação | Resultado | O que comprova |
|---|---|---|
| `ps -eo pid,ppid,stat,etime,comm \| sort -k6` | Só processo Codex, shell e comandos de inspeção na amostra | Não havia build Node/npm aparente naquele instante; não informa estado dos containers. |
| `ss -ltn` | Sem sockets TCP em listen | Nenhuma porta TCP local escutando naquele instante. |
| `git status --short --branch` / `git status --porcelain=v1` | `## codex/v0.8.0`; status limpo antes deste complemento | Não havia modificações Git rastreadas/não rastreadas naquele ponto. |
| `git branch --show-current` | `codex/v0.8.0` | Branch atual. |
| `git log -1` / `git show --stat HEAD` | HEAD `27759eb`, handoff Gemini | Último commit e arquivos incluídos. |
| `git log -5 --stat` e `git log -S ...` | Código consolidado em `1bcb40d`; handoff em `27759eb` | Os símbolos de uptime/timeline/firmware aparecem no checkpoint de código. Não valida execução. |
| `find` de arquivos e `test -e .env` | Handoff Gemini presente; `.env` local presente (conteúdo não lido) | Presença/caminhos apenas. |
| `jq empty handoff/codex/PROXIMAS_TAREFAS.json` | `json_valid` | Valida somente a sintaxe do backlog JSON. |
| Leitura estática de `package.json`, `vite.config.ts`, scripts, rotas e módulos | Feita com `cat`, `sed`, `grep`, `find` | Inspeção da fonte; não compila nem executa lógica. |
| `node --version; npm --version` | Ambos `command not found` | Ferramentas indisponíveis nesta sessão. |
| `docker ps --format ...` | `permission denied` ao socket Docker | Não foi possível listar containers. Nenhum container foi iniciado/parado. |
| Busca `rg` | `rg: command not found` | Substituída por `grep`/`find`. |

## Não executado

- `npm install`, `npm run build`, `npm run lint`, `npm test`, `node --check` e `scripts/automation/test-dev.sh`.
- `docker compose up`, `down` e `build` não foram executados. `docker ps` foi tentado e falhou por permissão no socket; nenhuma operação de alteração foi tentada.
- `curl`, navegador, screenshots, endpoints autenticados, MongoDB real ou PostgreSQL.
- Instalação, empacotamento, deploy ou publicação.

## Conclusão permitida

É possível afirmar apenas que as estruturas e rotas descritas estão no código versionado e que a árvore estava limpa antes deste handoff. Não há evidência nesta missão de build bem-sucedido, funcionamento de API, comportamento visual ou aprovação funcional.
