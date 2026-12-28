# Preflight de produção

Este material descreve os arquivos de referência para produção. Nada neste documento foi executado no ambiente DEV nem em servidor remoto.

## Antes de subir

1. Confirme que o MongoDB externo é versão 4.4 ou superior e que a credencial de `MONGODB_URI` tem somente a role `read` no banco GenieACS.
2. Crie `/etc/genieanalytics/production.env` a partir de `deploy/env.production.example`, fora do repositório. Use uma senha PostgreSQL URL-safe ou faça URL-encode dos caracteres reservados em `ANALYTICS_HISTORY_URL`.
3. Gere uma `ANALYTICS_CONFIG_KEY` aleatória uma única vez e guarde uma cópia segura. Trocar essa chave impede a descriptografia das conexões MongoDB já salvas.
4. Defina senha inicial exclusiva com pelo menos 12 caracteres. Não reutilize a senha de DEV.
5. Configure um proxy externo com HTTPS para encaminhar à porta local `8030`. A API mantém `COOKIE_SECURE=true`; o Compose mantém TLS desligado apenas entre o proxy e os containers.
6. Confira os valores de `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` e `ANALYTICS_HISTORY_URL`; os quatro precisam apontar ao mesmo banco.

## Arquivos preparados

`docker-compose.production.yml` não cria MongoDB, não carrega seed e não publica a porta PostgreSQL. O histórico PostgreSQL usa o volume persistente `genieanalytics-production-history`. Os containers têm rotação de log de 10 MB e cinco arquivos.

O arquivo Compose usa o env file fixo `/etc/genieanalytics/production.env`. A API inicia com `APP_MODE=production`, `COOKIE_SECURE=true` e banco operacional sem sufixo `_dev`.

## Backup e restauração do histórico

Faça backup antes de mudanças no esquema ou de migrações de histórico. Exemplo de backup custom PostgreSQL:

```bash
docker compose --env-file /etc/genieanalytics/production.env -f docker-compose.production.yml exec -T history-db \
  sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  > /caminho-seguro/genieanalytics-history.dump
```

Confira que o arquivo existe, tem tamanho plausível e pode ser listado:

```bash
pg_restore --list /caminho-seguro/genieanalytics-history.dump
```

Para recuperar, pare a API e restaure o arquivo em um banco PostgreSQL vazio ou em uma instância de recuperação isolada. Não use `--clean` contra o banco ativo sem um plano de recuperação aprovado.

```bash
docker compose --env-file /etc/genieanalytics/production.env -f docker-compose.production.yml stop analytics frontend
docker compose --env-file /etc/genieanalytics/production.env -f docker-compose.production.yml exec -T history-db \
  sh -c 'pg_restore --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < /caminho-seguro/genieanalytics-history.dump
```

O comando de restauração acima é apenas uma referência operacional: valide o destino e o estado do banco antes de executá-lo. Não remova volumes para tentar reparar uma instalação.

## Migração de ciclo de vida

A migração `backend/scripts/migrate-login-lifecycle.mjs` apaga eventos que não sejam `login_changed` e remove `cpe_identity_history` dentro de uma transação. Ela não é executada pelo servidor. Execute-a somente depois de criar e verificar um backup, definindo `ANALYTICS_LIFECYCLE_BACKUP_REFERENCE` para identificar esse backup.
