# GenieACS Analytics

Painel de acompanhamento de CPEs com backend Node.js e Fastify, frontend React e histórico em PostgreSQL. O coletor lê o MongoDB existente do GenieACS e compara as observações pelo número de série. Por padrão, a coleta ocorre a cada 50 minutos.

**[Diagrama de arquitetura](arquitetura.html)** · Abra o arquivo no navegador ou acesse `/analytics/arquitetura.html` após a instalação. O diagrama interativo mostra CWMP, Inform, FS, NBI, UI, os bancos e o caminho dos dados.

## Instalação com Docker Compose

O pacote contém três serviços. O Nginx entrega o frontend e encaminha as chamadas a `/analytics/api/` para a API na porta interna 3080. O PostgreSQL mantém o histórico e os dados administrativos no volume `history_data`. O MongoDB do GenieACS é externo.

Antes de atualizar uma instalação existente, faça backup do banco, do arquivo de configuração e da chave de configuração. Preserve o nome do projeto Compose e confira o volume e as credenciais existentes.

1. Copie `.env.example` para `.env` e restrinja a leitura do arquivo ao seu usuário.
2. Preencha as variáveis abaixo. Para cada valor hexadecimal novo, execute `openssl rand -hex 32` separadamente.
3. Configure um proxy HTTPS no host para encaminhar `/analytics/` a `http://127.0.0.1:8080/analytics/` preservando o caminho. A sessão usa cookie Secure.
4. Inicie os serviços na raiz do repositório.

| Variável | Valor |
|---|---|
| `MONGODB_URI` | URI acessível pelo contêiner com usuário de leitura do GenieACS |
| `MONGODB_DATABASE` | Nome da base operacional, por padrão `genieacs` |
| `POSTGRES_PASSWORD` | Senha hexadecimal para a nova instalação, usada também na URI de conexão |
| `ANALYTICS_CONFIG_KEY` | Chave hexadecimal persistente para as conexões salvas |
| `ANALYTICS_INITIAL_ADMIN_PASSWORD` | Senha inicial exclusiva de 12 a 256 caracteres para o usuário `admin` |

```sh
docker compose -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:8080/analytics/api/health
```

Aguarde a API ficar saudável. Acesse `/analytics/` pelo seu domínio HTTPS e altere a senha no primeiro acesso. O endpoint de saúde verifica a conexão com os dois bancos. A disponibilidade das métricas depende dos parâmetros coletados pelo GenieACS.

## Código

- `backend/src/server.mjs` inicia a API e agenda as coletas.
- `backend/src/history.mjs` registra amostras, alterações e eventos.
- `backend/src/control.mjs` gerencia usuários, permissões e conexões.
- `frontend/src/` contém a interface principal.
- `deploy/nginx/default.conf` configura o proxy interno.

Consulte a [licença](LICENSE) do projeto.
