# GenieACS Analytics

Painel de análise e ciclo de vida das CPEs, instalado ao lado do GenieACS em Debian 13.

## Instalação

Execute no servidor Debian 13 com o GenieACS instalado em `/opt/genieacs`:

```sh
git clone https://github.com/andrebolzan/GenieAnalytics.git
cd GenieAnalytics
./install.sh
```

Execute diretamente como `root` ou como usuário com `sudo` configurado. O instalador copia os arquivos da aplicação para `/opt/genieanalytics`. Ele não move nem altera arquivos ou dados de CPE do GenieACS.

O instalador lê `/opt/genieacs/genieacs.env` como texto, sem executar o arquivo. Usa `GENIEACS_MONGODB_CONNECTION_URL` para se autenticar no MongoDB e descobrir host, porta e banco. Na primeira instalação, gera uma senha aleatória para `analytics_ro`, cria a conta no banco `admin` com a role `read` apenas no banco GenieACS e grava a credencial codificada em `MONGODB_URI` no arquivo `/etc/genieanalytics/production.env` (modo 0600). Não reutiliza nem grava a senha da conta do serviço GenieACS.

Para criar a conta, o usuário MongoDB indicado em `GENIEACS_MONGODB_CONNECTION_URL` precisa ter privilégio `createUser` no banco `admin` (por exemplo, role `userAdmin` ou equivalente). Se não tiver, a instalação para com erro e não troca nem remove usuários existentes. Se `analytics_ro` já existir sem um arquivo de configuração do Analytics, o instalador também para para evitar redefinir a senha de uma conta existente. Se `production.env` já existir, ele preserva a configuração e as contas atuais.

O instalador usa temporariamente a imagem `mongo:7` como cliente `mongosh`; ela não armazena dados do GenieACS. O NBI local usa `NBI_PORT` de `genieacs.env`; sem essa variável, usa a porta 7557. O NBI padrão não exige autenticação: mantenha-o restrito ao loopback. As ações Summon e reinício usam o NBI; não há ação de factory reset.

## Componentes e portas

- Frontend Nginx: `127.0.0.1:8030`, destinado ao proxy HTTPS já instalado no servidor.
- API Fastify: `127.0.0.1:3085`, mantendo livre a porta 3080 do serviço Analytics que já existe no host.
- PostgreSQL do Analytics: `127.0.0.1:5434`; guarda contas Analytics, histórico, telemetria e controle.
- MongoDB GenieACS: leitura com a conta `analytics_ro`; o banco de origem e os dados das CPEs permanecem no lugar.

A senha inicial do administrador Analytics também é gerada e exibida uma vez pelo instalador. Guarde-a e troque-a no primeiro acesso.

## Operação

```sh
docker compose --project-name genieanalytics-production \
  -f /opt/genieanalytics/docker-compose.prod.yml \
  --env-file /etc/genieanalytics/production.env ps

docker compose --project-name genieanalytics-production \
  -f /opt/genieanalytics/docker-compose.prod.yml \
  --env-file /etc/genieanalytics/production.env logs -f analytics
```

Faça backup do volume PostgreSQL antes de atualizar. Valide instalação, acesso MongoDB, logins e ações NBI em QA antes de usar em produção.
