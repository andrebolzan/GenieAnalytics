# Alterações e checkpoints

## Estado Git observado antes deste complemento

- Branch: `codex/v0.8.0`.
- HEAD: `27759eb chore: handoff GenieAnalytics para Duardo e seus Meninos`.
- Commit anterior que contém a consolidação de código: `1bcb40d qa: consolidar v0.9.0-preview com estrutura profissional e correções de segurança`.
- `git status --porcelain=v1` estava vazio. Não havia arquivos modificados ou não rastreados antes de criar `handoff/codex/`.
- O commit `27759eb` contém o handoff do Gemini e scripts de automação. Este Codex não alterou esse material.

## Código relevante preservado no commit `1bcb40d`

Os arquivos abaixo têm implementação cumulativa que o próximo agente deve revisar antes de alterar:

- `backend/src/history.mjs` — schema PostgreSQL, snapshots, alterações, lifecycle, uptime/reboots, timeline, RSSI e conformidade de firmware.
- `backend/src/server.mjs` — projeções/normalização do Mongo, coletor periódico, rotas HTTP, relatórios, health e métricas do host.
- `backend/src/control.mjs` e `backend/src/auth.mjs` — usuários/settings/ACL/conexões, sessões e migração para PostgreSQL.
- `frontend/src/App.tsx` — dashboard, estado de navegação, carga dos KPIs e tema.
- `frontend/src/CpeWorkspace.tsx` — lista, ficha e guias CPE.
- `frontend/src/AdminPanel.tsx` — usuários, conexões, ACL, settings e recomendações de firmware.
- `frontend/src/DesignReset.css`, `frontend/src/App.css`, `frontend/src/v0.5-netbox.css` — apresentação/temas.
- `docker-compose.yml`, `docker-compose.prod.yml`, `deploy/`, `backend/Dockerfile`, `frontend/Dockerfile` — runtime/infra; ownership de Gemini conforme orientação do operador.

## Alterações desta missão

Somente documentos novos em `handoff/codex/`, criados para complementar o handoff do Gemini sem editar os arquivos irmãos. Os nove documentos foram preservados no commit local `4ef323d`; commits documentais lineares posteriores corrigiram as referências e registraram a validação do JSON. Não houve alteração de código, push ou reescrita de histórico. O checkpoint foi criado porque o pedido explícito do operador autorizou commit local restrito a este diretório.

## Arquivos locais que não devem ser incluídos

- `.env` existe no workspace; o conteúdo não foi aberto e não deve ser copiado para Git, tarball, logs ou handoff.
- `node_modules/`, `dist/`, arquivos `.zip`/`.tar.gz` e dados de produção não fazem parte do checkpoint.
- O estado limpo do Git não prova ausência de `.env` local: o arquivo pode estar ignorado por `.gitignore`.
