# Ambiente de desenvolvimento observado

## Caminho e versão

- Repositório: `/home/andre/Área de trabalho/teste CPE/GenieAnalytics`.
- Branch: `codex/v0.8.0`; HEAD observado `27759eb`.
- Versão declarada nos `package.json`: `0.9.0-preview`.
- Node e npm não estão disponíveis neste notebook. Backend tem `node_modules/`; frontend não tem.
- Docker existe como comando, mas esta sessão recebeu `permission denied` no socket `/var/run/docker.sock`.
- Existe `.env` local. Ele não foi lido, alterado ou copiado. Não assumir que valores dele são válidos no ambiente Duardo.

## Pacotes e comandos declarados

Não há `package.json` na raiz. Os scripts estão separados:

- Backend: `backend/package.json` oferece somente `npm start` (`node src/server.mjs`).
- Frontend: `frontend/package.json` oferece `npm run dev`, `npm run build`, `npm run lint` e `npm run preview`.
- O frontend Vite define `base: '/analytics/'`, mas `frontend/vite.config.ts` não define proxy `/analytics/api`.
- Não existe comando `npm test` declarado na raiz; `handoff/project.json` está desatualizado nesse ponto.

### Scripts disponíveis, lidos mas não executados

```bash
bash scripts/automation/bootstrap-dev.sh
bash scripts/automation/test-dev.sh
bash scripts/automation/healthcheck.sh
bash scripts/automation/build-dev.sh
bash scripts/automation/start-dev.sh
bash scripts/automation/stop-dev.sh
```

Cuidados antes de usá-los:

- `bootstrap-dev.sh` executa `npm install` em backend/frontend; se `.env` não existir, copia `.env.example`. Não foi executado.
- `test-dev.sh` executa `node --check` nos módulos listados e `npm run lint` no frontend. Não contém teste de API/DB e não foi executado.
- `healthcheck.sh` consulta `http://localhost:3080/analytics/api/health`; nenhum serviço respondeu/foi consultado nesta missão.
- `build-dev.sh`, apesar do nome, faz build Docker com `docker-compose.prod.yml`.
- `start-dev.sh` sobe e `stop-dev.sh` derruba `docker-compose.prod.yml`. Não executar como controle do ambiente dev.
- `package-release.sh` inclui `.` no tar sem excluir `.env`. Não executar até correção e conferência do artefato.

## Compose e portas

- `docker-compose.yml` define Mongo de demonstração, PostgreSQL de histórico, API e frontend. O serviço frontend publica bindings locais nas portas 8030 e 3080; ambas chegam ao Nginx do frontend, que encaminha `/analytics/api` ao serviço API. Os dados do Mongo são fixtures de `deploy/mongodb/init-mongo.js`, não o GenieACS real.
- O Compose contém valores locais de demonstração embutidos. Eles não são credenciais de produção e foram omitidos deste documento.
- `docker-compose.prod.yml` é separado; não foi iniciado nem inspecionado por execução.
- Nesta missão, a consulta `docker ps` falhou por permissão. Não se conhece o estado de volumes/containers nem se deve rodar `down`.

## Execução pretendida (não comprovada neste notebook)

Após o responsável do novo ambiente preparar Docker/dependências, validar primeiro o alvo do Compose e a proteção de `.env`. O Compose de desenvolvimento pode ser iniciado da raiz com:

```bash
docker compose -f docker-compose.yml up -d --build
curl -f http://127.0.0.1:8030/analytics/api/health
```

Para encerrar somente o Compose de desenvolvimento, sem apagar volumes:

```bash
docker compose -f docker-compose.yml down
```

Esses comandos são derivados do arquivo Compose, não foram executados nem aprovados como procedimento operacional. O `docker-compose.yml` atual usa Mongo sintético e credenciais demonstrativas; nunca aponte essa configuração para produção sem revisão. Verifique processos/containers existentes antes de iniciar ou parar qualquer stack.

Para checks do código, depois de Node/npm instalados e dependências preparadas:

```bash
cd backend && npm install
cd ../frontend && npm install
cd .. && bash scripts/automation/test-dev.sh
```

`test-dev.sh` cobre apenas sintaxe backend e lint frontend. Build frontend separado:

```bash
cd frontend && npm run build
```

Nenhum desses comandos foi executado nesta missão. Não use `npm test` como se existisse; não há script de teste declarado.

## Variáveis de ambiente

Os nomes do `.env.example`/código incluem, entre outros: `APP_MODE`, `PORT`, `HOST`, `MONGODB_URI`, `MONGODB_DATABASE`, `MONGODB_URI_2`, `MONGODB_DATABASE_2`, `ANALYTICS_HISTORY_URL`, `ANALYTICS_AUTH_URI`, `ANALYTICS_AUTH_DB`, `ANALYTICS_AUTH_PASSWORD`, `ANALYTICS_INITIAL_ADMIN_PASSWORD`, `ANALYTICS_DEV_ADMIN_PASSWORD`, `ANALYTICS_CONFIG_KEY`, `ANALYTICS_CPE_SAMPLE_INTERVAL_MS`, `ANALYTICS_CPE_SAMPLE_RETENTION_DAYS`, `ANALYTICS_CPE_DIFF_RETENTION_DAYS`, `COOKIE_SECURE`, `TLS_ENABLED`, `TLS_CERT_PATH` e `TLS_KEY_PATH`.

Os valores locais não foram consultados. Gere/forneça segredos no ambiente responsável; não reutilize valores demonstrativos do Compose e não altere a senha existente como parte do handoff.
