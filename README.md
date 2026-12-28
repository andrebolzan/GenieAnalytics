# GenieACS Analytics

GenieACS Analytics é uma aplicação web para consultar e analisar CPEs gerenciadas pelo GenieACS. Ela lê o MongoDB operacional do ACS e mantém históricos e configurações próprios no PostgreSQL.

## Como funciona

```text
Navegador → Nginx / frontend → API Fastify
                                  ├── MongoDB do GenieACS (leitura)
                                  └── PostgreSQL do Analytics (histórico e controle)
```

- **Frontend:** React, servido pelo Nginx na porta local `8030`.
- **API:** Fastify, acessível internamente pelo frontend na porta `3080`.
- **MongoDB:** banco existente do GenieACS. Configure uma conta com permissão somente de leitura para a aplicação.
- **PostgreSQL:** banco criado pelo Compose para histórico e controle do Analytics. Os dados ficam no volume `genieanalytics-production-history`.

A aplicação não substitui o GenieACS e não cria nem altera CPEs. As consultas ao MongoDB do ACS são somente leitura.

O catálogo dos paths TR-069 confirmados por fabricante, modelo e firmware fica em [CPE-Mapping](./CPE-Mapping/README.md). O [JSON dos mapeamentos](./CPE-Mapping/cpe-mappings.json) pode ser baixado diretamente do GitHub.

O menu administrativo **Serviços** mostra o estado da interface e da API e verifica a conectividade com PostgreSQL e MongoDB. Nginx, Docker e processos GenieACS (CWMP, NBI e FS) são identificados separadamente; ficam como “não monitorado” enquanto não houver uma sonda configurada para eles.

## Instalação em produção

O Compose de produção usa o MongoDB de um GenieACS já existente e cria somente o PostgreSQL do Analytics. Ele publica a interface em `127.0.0.1:8030`; use um proxy HTTPS externo para acesso pela rede.

### Requisitos

- Debian 13 com Docker Engine e o plugin Docker Compose v2 instalados.
- Acesso de rede do container da API ao MongoDB do GenieACS.
- Uma conta MongoDB com permissão `read` no banco usado pelo GenieACS.
- Um proxy HTTPS externo para disponibilizar a aplicação aos usuários.

### Baixar e configurar

```bash
git clone https://github.com/andrebolzan/GenieAnalytics.git
cd GenieAnalytics
sudo install -d -m 700 /etc/genieanalytics
sudo install -m 600 deploy/env.production.example /etc/genieanalytics/production.env
sudoedit /etc/genieanalytics/production.env
```

No arquivo `/etc/genieanalytics/production.env`, substitua todos os valores de exemplo. Configure:

- `MONGODB_URI` e `MONGODB_DATABASE` para o MongoDB real do GenieACS. A URI deve usar a conta somente leitura.
- `POSTGRES_DB`, `POSTGRES_USER` e `POSTGRES_PASSWORD` para o banco de histórico do Analytics.
- `ANALYTICS_HISTORY_URL` com os mesmos usuário, senha e banco PostgreSQL. Codifique na URL os caracteres reservados da senha.
- `ANALYTICS_CONFIG_KEY` com uma chave aleatória estável. Gere uma vez com `openssl rand -hex 32` e preserve essa chave em backup.
- `ANALYTICS_INITIAL_ADMIN_PASSWORD` com uma senha exclusiva de pelo menos 12 caracteres.
- `ANALYTICS_HTTP_BIND_PORT` se a porta local `8030` estiver ocupada.

Mantenha `production.env` fora do repositório e restrito ao usuário administrador do servidor. Não use senhas de DEV.

### Iniciar

Na raiz do repositório:

```bash
sudo docker compose \
  --env-file /etc/genieanalytics/production.env \
  -f docker-compose.production.yml \
  up -d --build
```

Confira os containers e o health check da API:

```bash
sudo docker compose \
  --env-file /etc/genieanalytics/production.env \
  -f docker-compose.production.yml ps

curl -fsS http://127.0.0.1:8030/analytics/api/health
```

A interface local fica em `http://127.0.0.1:8030/analytics/`. Para acesso remoto, configure seu proxy HTTPS para encaminhar à porta local indicada por `ANALYTICS_HTTP_BIND_PORT`.

### Ver logs e atualizar

```bash
sudo docker compose --env-file /etc/genieanalytics/production.env -f docker-compose.production.yml logs -f analytics frontend history-db
```

Depois de obter uma versão publicada e revisar as mudanças, atualize o código e recrie os serviços:

```bash
git pull --ff-only
sudo docker compose --env-file /etc/genieanalytics/production.env -f docker-compose.production.yml up -d --build
```

## Instalação de um pacote fonte

O pacote `.tar.gz` contém o código-fonte e o Compose de produção. Extraia-o, entre na pasta extraída e siga a mesma configuração acima. O pacote não inclui credenciais, dados de CPE nem os arquivos locais usados no Compose de DEV.

Este repositório oferece o procedimento manual de produção descrito acima. Ainda não há um instalador de um comando (`install.sh`).

## Execução para desenvolvimento

O Compose `docker-compose.yml` é exclusivo para DEV. Ele cria MongoDB e PostgreSQL locais e usa bancos com sufixo `_dev`; não o aponte para o MongoDB de produção do GenieACS.

## Limites conhecidos da instalação

- O procedimento acima descreve o Compose e os arquivos de produção disponíveis. A instalação em Debian 13 ainda precisa ser validada em uma máquina limpa.
- A tela Serviços verifica diretamente a API, PostgreSQL e MongoDB. Docker, Nginx e os processos CWMP/NBI/FS precisam de sondas separadas para apresentar estado operacional.
- O PostgreSQL do Analytics é persistente. Faça backup do volume e da chave `ANALYTICS_CONFIG_KEY` antes de atualizações ou migrações.
