#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_PATH="$(readlink -f "$0")"
SOURCE_DIR="$(cd "$(dirname "$SCRIPT_PATH")" && pwd -P)"
APP_DIR="/opt/genieanalytics"
GENIEACS_ENV="/opt/genieacs/genieacs.env"
ENV_DIR="/etc/genieanalytics"
ENV_FILE="$ENV_DIR/production.env"
TEMP_ENV=""

log() { printf '[genieanalytics] %s\n' "$*"; }
fail() { printf '[genieanalytics] ERRO: %s\n' "$*" >&2; exit 1; }

if [ "$EUID" -ne 0 ]; then
  command -v sudo >/dev/null 2>&1 || fail "Execute como root ou instale sudo."
  exec sudo -- "$SCRIPT_PATH" "$@"
fi

[ -r /etc/os-release ] || fail "Não foi possível identificar o sistema operacional."
. /etc/os-release
[ "$ID" = "debian" ] && [ "$VERSION_ID" = "13" ] || fail "Este instalador exige Debian 13 (Trixie)."
if ! command -v python3 >/dev/null 2>&1 || ! command -v tar >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y python3 tar
fi
[ -r "$GENIEACS_ENV" ] || fail "Não encontrei $GENIEACS_ENV. O GenieACS precisa estar instalado nesse caminho."

read_genieacs_env() {
  python3 - "$GENIEACS_ENV" "$1" <<'PYENV'
from pathlib import Path
import sys
file_name, wanted = sys.argv[1], sys.argv[2]
for raw in Path(file_name).read_text(encoding="utf-8").splitlines():
    line = raw.strip()
    if not line or line.startswith("#"):
        continue
    if line.startswith("export "):
        line = line[7:].lstrip()
    key, sep, value = line.partition("=")
    if sep and key.strip() == wanted:
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        print(value, end="")
        raise SystemExit(0)
raise SystemExit(1)
PYENV
}

read_app_env() {
  python3 - "$ENV_FILE" "$1" <<'PYENV'
from pathlib import Path
import sys
try:
    lines = Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()
except FileNotFoundError:
    raise SystemExit(1)
for line in lines:
    key, sep, value = line.partition("=")
    if sep and key.strip() == sys.argv[2]:
        print(value.strip().strip("\"'"), end="")
        raise SystemExit(0)
raise SystemExit(1)
PYENV
}

set_app_env() {
  APP_ENV_KEY="$1" APP_ENV_VALUE="$2" python3 - "$ENV_FILE" <<'PYENV'
from pathlib import Path
import os, sys
path = Path(sys.argv[1])
lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
mode = path.stat().st_mode & 0o777 if path.exists() else 0o600
key, value = os.environ["APP_ENV_KEY"], os.environ["APP_ENV_VALUE"]
replacement = f"{key}={value}"
for index, line in enumerate(lines):
    current, sep, _ = line.partition("=")
    if sep and current.strip() == key:
        lines[index] = replacement
        break
else:
    lines.append(replacement)
temporary = path.with_name(path.name + ".tmp")
temporary.write_text("\n".join(lines) + "\n", encoding="utf-8")
temporary.chmod(mode)
temporary.replace(path)
PYENV
}

GENIEACS_MONGODB_CONNECTION_URL="$(read_genieacs_env GENIEACS_MONGODB_CONNECTION_URL)" || fail "GENIEACS_MONGODB_CONNECTION_URL ausente em $GENIEACS_ENV."
[ -n "$GENIEACS_MONGODB_CONNECTION_URL" ] || fail "GENIEACS_MONGODB_CONNECTION_URL está vazio."

install_docker() {
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    systemctl enable --now docker
    return
  fi

  for package in docker.io docker-compose docker-doc podman-docker containerd runc; do
    if dpkg -s "$package" >/dev/null 2>&1; then
      fail "O pacote conflitante '$package' está instalado. Remova ou migre esse pacote manualmente e execute novamente."
    fi
  done

  log "Instalando Docker Engine e Docker Compose Plugin pelo repositório oficial."
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc

  ARCH="$(dpkg --print-architecture)"
  case "$ARCH" in
    amd64|arm64|armhf|ppc64el) ;;
    *) fail "Arquitetura Docker não suportada pelo instalador: $ARCH" ;;
  esac

  printf 'Types: deb\nURIs: https://download.docker.com/linux/debian\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' \
    "$VERSION_CODENAME" "$ARCH" > /etc/apt/sources.list.d/docker.sources
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
  docker compose version >/dev/null
  docker info >/dev/null
}

install_docker
command -v curl >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y curl
command -v openssl >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y openssl
command -v ss >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y iproute2
[ -f "$SOURCE_DIR/docker-compose.production.yml" ] || fail "docker-compose.production.yml não existe na origem do clone."
[ -f "$SOURCE_DIR/deploy/nginx/production.conf" ] || fail "deploy/nginx/production.conf não existe no pacote."
[ -f "$SOURCE_DIR/deploy/nginx/production-http.conf" ] || fail "deploy/nginx/production-http.conf não existe no pacote."
[ -f "$SOURCE_DIR/deploy/nginx/render-config.sh" ] || fail "deploy/nginx/render-config.sh não existe no pacote."
[ -f "$SOURCE_DIR/deploy/certbot/50-genieanalytics-reload" ] || fail "Hook de renovação TLS ausente no pacote."

# If the stack exists, its database mount takes precedence over defaults.
HISTORY_VOLUME_NAME="$(read_app_env HISTORY_VOLUME_NAME 2>/dev/null || true)"
db_container="$(docker ps -aq --filter label=com.docker.compose.project=genieanalytics-production --filter label=com.docker.compose.service=history-db)"
if [ -n "$db_container" ]; then
  current_volume="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' "$db_container")"
  [ -n "$current_volume" ] || fail "Mount PostgreSQL sem volume nomeado. Verifique a implantação."
  [ -z "$HISTORY_VOLUME_NAME" ] || [ "$HISTORY_VOLUME_NAME" = "$current_volume" ] || fail "Volume configurado diverge do PostgreSQL existente."
  HISTORY_VOLUME_NAME="$current_volume"
fi
if [ -f "$ENV_FILE" ]; then
  if [ -z "$HISTORY_VOLUME_NAME" ]; then
    for candidate in genieanalytics-production_history_data genieanalytics-production-history; do
      if docker volume inspect "$candidate" >/dev/null 2>&1; then
        [ -z "$HISTORY_VOLUME_NAME" ] || fail "Dois volumes existentes. Identifique HISTORY_VOLUME_NAME em $ENV_FILE."
        HISTORY_VOLUME_NAME="$candidate"
      fi
    done
  fi
  [ -n "$HISTORY_VOLUME_NAME" ] && docker volume inspect "$HISTORY_VOLUME_NAME" >/dev/null 2>&1 ||
    fail "Volume de histórico ausente. Atualização interrompida antes de criar um banco vazio."
else
  [ -z "$db_container" ] || fail "PostgreSQL existente sem $ENV_FILE. Recupere a configuração original."
  HISTORY_VOLUME_NAME=genieanalytics-production_history_data
  for candidate in "$HISTORY_VOLUME_NAME" genieanalytics-production-history; do
    if docker volume inspect "$candidate" >/dev/null 2>&1; then
      fail "Histórico existente sem $ENV_FILE. Recupere a configuração original."
    fi
  done
fi
export HISTORY_VOLUME_NAME

if [ "$SOURCE_DIR" != "$APP_DIR" ]; then
  log "Copiando apenas os arquivos do projeto para $APP_DIR; os dados do GenieACS ficam no lugar."
  install -d -o root -g root -m 0755 "$APP_DIR"
  tar --no-same-owner -C "$SOURCE_DIR" --exclude=.git --exclude=.env --exclude=node_modules --exclude=dist -cf - . |
    tar --no-same-owner -C "$APP_DIR" -xf -
fi

DOCKER_GATEWAY="$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null || true)"
[ -n "$DOCKER_GATEWAY" ] || fail "Não foi possível detectar o gateway da rede bridge do Docker."
case "$DOCKER_GATEWAY" in *[!0-9.]*|'') fail "Gateway Docker inválido: $DOCKER_GATEWAY" ;; esac

GENIEACS_SSL_CERT="$(read_genieacs_env GENIEACS_UI_SSL_CERT 2>/dev/null || true)"
GENIEACS_SSL_KEY="$(read_genieacs_env GENIEACS_UI_SSL_KEY 2>/dev/null || true)"
ANALYTICS_TLS_ENABLED="false"
ANALYTICS_SSL_DIR="/etc/letsencrypt/live/acs.fixfibra.net.br"
ANALYTICS_SSL_HOST_ROOT="/etc/letsencrypt"
ANALYTICS_SSL_CERT_FILE="fullchain.pem"
ANALYTICS_SSL_KEY_FILE="privkey.pem"
ANALYTICS_SERVER_NAME="_"
ANALYTICS_FRONTEND_CONTAINER_PORT="80"
if [ -n "$GENIEACS_SSL_CERT" ] || [ -n "$GENIEACS_SSL_KEY" ]; then
  [ -n "$GENIEACS_SSL_CERT" ] && [ -n "$GENIEACS_SSL_KEY" ] || fail "GENIEACS_UI_SSL_CERT e GENIEACS_UI_SSL_KEY precisam estar definidos juntos."
  [ -r "$GENIEACS_SSL_CERT" ] && [ -r "$GENIEACS_SSL_KEY" ] || fail "Os certificados configurados no GenieACS não estão acessíveis: $GENIEACS_SSL_CERT / $GENIEACS_SSL_KEY."
  [ "$(dirname "$GENIEACS_SSL_CERT")" = "$(dirname "$GENIEACS_SSL_KEY")" ] || fail "Certificado e chave do GenieACS precisam estar no mesmo diretório para montagem do frontend."
  ANALYTICS_TLS_ENABLED="true"
  ANALYTICS_SSL_DIR="$(dirname "$GENIEACS_SSL_CERT")"
  ANALYTICS_SSL_CERT_FILE="$(basename "$GENIEACS_SSL_CERT")"
  ANALYTICS_SSL_KEY_FILE="$(basename "$GENIEACS_SSL_KEY")"
  ANALYTICS_FRONTEND_CONTAINER_PORT="443"
  case "$GENIEACS_SSL_CERT" in
    /etc/letsencrypt/*) ANALYTICS_SSL_HOST_ROOT="/etc/letsencrypt" ;;
    *) ANALYTICS_SSL_HOST_ROOT="$(dirname "$GENIEACS_SSL_CERT")" ;;
  esac
  case "$ANALYTICS_SSL_DIR" in
    */live/*) ANALYTICS_SERVER_NAME="$(basename "$ANALYTICS_SSL_DIR")" ;;
  esac
fi

ANALYTICS_API_PORT="$(read_app_env ANALYTICS_API_PORT 2>/dev/null || true)"
[ -n "$ANALYTICS_API_PORT" ] || ANALYTICS_API_PORT="3085"
case "$ANALYTICS_API_PORT" in *[!0-9]*|'') fail "ANALYTICS_API_PORT inválida em $ENV_FILE." ;; esac
analytics_container_owns_port() {
  local container
  for container in $(docker ps -q --filter label=com.docker.compose.project=genieanalytics-production --filter label=com.docker.compose.service=analytics); do
    if docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$container" 2>/dev/null | grep -Fxq "PORT=$ANALYTICS_API_PORT"; then
      return 0
    fi
  done
  return 1
}
while ss -H -ltn "sport = :$ANALYTICS_API_PORT" 2>/dev/null | grep -q . && ! analytics_container_owns_port; do
  log "Porta API $ANALYTICS_API_PORT ocupada por outro processo; escolhendo uma porta livre sem interrompê-lo."
  ANALYTICS_API_PORT=$((ANALYTICS_API_PORT + 1))
  [ "$ANALYTICS_API_PORT" -le 3199 ] || fail "Não encontrei porta livre para a API entre 3085 e 3199."
done

if [ ! -f "$ENV_FILE" ]; then
  ANALYTICS_RO_PASSWORD="$(openssl rand -hex 32)"

  MONGO_CONFIG="$(GENIEACS_MONGO_URI="$GENIEACS_MONGODB_CONNECTION_URL" ANALYTICS_RO_PASSWORD="$ANALYTICS_RO_PASSWORD" python3 - <<'PYMONGO'
import os
from urllib.parse import parse_qsl, quote, unquote, urlencode, urlsplit, urlunsplit

uri = os.environ["GENIEACS_MONGO_URI"]
password = os.environ["ANALYTICS_RO_PASSWORD"]
parts = urlsplit(uri)
if parts.scheme not in ("mongodb", "mongodb+srv") or not parts.hostname:
    raise SystemExit("URI MongoDB do GenieACS inválida.")
database = unquote(parts.path.lstrip("/").split("/", 1)[0])
if not database:
    raise SystemExit("A URI MongoDB não informa o nome do banco.")
try:
    port = parts.port
except ValueError:
    raise SystemExit("Porta inválida na URI MongoDB.")
host = parts.hostname
host_text = f"[{host}]" if ":" in host else host
if port is not None:
    host_text += f":{port}"
netloc = "analytics_ro:" + quote(password, safe="") + "@" + host_text
query = [(key, value) for key, value in parse_qsl(parts.query, keep_blank_values=True) if key.lower() != "authsource"]
query.append(("authSource", "admin"))
analytics_uri = urlunsplit((parts.scheme, netloc, parts.path, urlencode(query), parts.fragment))
print(analytics_uri)
print(database)
PYMONGO
  )"
  MONGODB_URI="$(printf '%s\n' "$MONGO_CONFIG" | sed -n '1p')"
  MONGODB_DATABASE="$(printf '%s\n' "$MONGO_CONFIG" | sed -n '2p')"
  [ -n "$MONGODB_URI" ] && [ -n "$MONGODB_DATABASE" ] || fail "Não foi possível derivar a conexão MongoDB de leitura."
  unset MONGO_CONFIG

  NBI_PORT="$(read_genieacs_env NBI_PORT 2>/dev/null || true)"
  if [ -z "$NBI_PORT" ]; then NBI_PORT="7557"; fi
  case "$NBI_PORT" in *[!0-9]*|'') fail "NBI_PORT inválida em $GENIEACS_ENV." ;; esac

  API_BIND_HOST="$DOCKER_GATEWAY"

  POSTGRES_PASSWORD="$(openssl rand -hex 24)"
  ANALYTICS_CONFIG_KEY="$(openssl rand -hex 32)"
  ANALYTICS_INITIAL_ADMIN_PASSWORD="$(openssl rand -hex 24)"
  ANALYTICS_HISTORY_URL="postgres://analytics_history:$POSTGRES_PASSWORD@127.0.0.1:5434/genieanalytics_history"
  GENIEACS_NBI_URL="http://127.0.0.1:$NBI_PORT"

  install -d -o root -g root -m 0750 "$ENV_DIR"
  MONGO_BOOTSTRAP_ENV="$(mktemp "$ENV_DIR/.mongo-bootstrap.XXXXXX")"
  chmod 0600 "$MONGO_BOOTSTRAP_ENV"
  trap 'if [ -n "$MONGO_BOOTSTRAP_ENV" ]; then rm -f "$MONGO_BOOTSTRAP_ENV"; fi' EXIT
  {
    printf 'GENIEACS_MONGO_URI=%s\n' "$GENIEACS_MONGODB_CONNECTION_URL"
    printf 'ANALYTICS_RO_PASSWORD=%s\n' "$ANALYTICS_RO_PASSWORD"
    printf 'MONGODB_DATABASE=%s\n' "$MONGODB_DATABASE"
  } > "$MONGO_BOOTSTRAP_ENV"

  log "Criando analytics_ro com role read no banco $MONGODB_DATABASE."
  if MONGO_BOOTSTRAP_RESULT="$(docker run --rm --network host --env-file "$MONGO_BOOTSTRAP_ENV" mongo:7@sha256:3210401160ca092340cc794e2c26a428032b9b7b17cefc96a7e347d894bb1e02 mongosh --nodb --quiet --eval "$(cat <<'MONGOJS'
const source = new Mongo(process.env.GENIEACS_MONGO_URI);
const admin = source.getDB("admin");
const created = admin.runCommand({
  createUser: "analytics_ro",
  pwd: process.env.ANALYTICS_RO_PASSWORD,
  roles: [{ role: "read", db: process.env.MONGODB_DATABASE }]
});
if (created.ok !== 1) {
  if (created.codeName === "UserAlreadyExists" || created.code === 51003) {
    print("ACCOUNT_EXISTS");
  } else {
    print("CREATE_FAILED:" + (created.codeName || created.code || "unknown"));
  }
  quit(1);
}
print("ACCOUNT_CREATED");
MONGOJS
)")"; then
    case "$MONGO_BOOTSTRAP_RESULT" in
      *ACCOUNT_CREATED*) ;;
      *) fail "A resposta do bootstrap MongoDB não confirmou a criação da conta analytics_ro." ;;
    esac
  else
    case "$MONGO_BOOTSTRAP_RESULT" in
      *ACCOUNT_EXISTS*) fail "A conta analytics_ro já existe. Ela foi preservada; configure a conexão Analytics com a senha existente ou trate a conta antes de instalar." ;;
      *CREATE_FAILED:Unauthorized*|*CREATE_FAILED:13*) fail "A credencial GENIEACS_MONGODB_CONNECTION_URL não pode criar usuários. É necessário conceder temporariamente createUser/userAdmin no banco admin ou criar analytics_ro por uma conta administrativa." ;;
      *) fail "Não foi possível criar analytics_ro. Verifique os logs do MongoDB, a conectividade e os privilégios da credencial GenieACS; nenhum usuário existente foi alterado." ;;
    esac
  fi

  unset ANALYTICS_RO_PASSWORD
  TEMP_ENV="$(mktemp "$ENV_DIR/production.env.XXXXXX")"
  trap 'if [ -n "$TEMP_ENV" ]; then rm -f "$TEMP_ENV"; fi; if [ -n "$MONGO_BOOTSTRAP_ENV" ]; then rm -f "$MONGO_BOOTSTRAP_ENV"; fi' EXIT
  {
    printf 'ANALYTICS_HTTPS_PORT=8030\n'
    printf 'ANALYTICS_API_BIND_HOST=%s\n' "$API_BIND_HOST"
    printf 'ANALYTICS_API_PORT=%s\n' "$ANALYTICS_API_PORT"
    printf 'ANALYTICS_UPSTREAM_HOST=%s\n' "$DOCKER_GATEWAY"
    printf 'ANALYTICS_TLS_ENABLED=%s\n' "$ANALYTICS_TLS_ENABLED"
    printf 'ANALYTICS_SSL_DIR=%s\n' "$ANALYTICS_SSL_DIR"
    printf 'ANALYTICS_SSL_HOST_ROOT=%s\n' "$ANALYTICS_SSL_HOST_ROOT"
    printf 'ANALYTICS_SSL_CERT_FILE=%s\n' "$ANALYTICS_SSL_CERT_FILE"
    printf 'ANALYTICS_SSL_KEY_FILE=%s\n' "$ANALYTICS_SSL_KEY_FILE"
    printf 'ANALYTICS_SERVER_NAME=%s\n' "$ANALYTICS_SERVER_NAME"
    printf 'ANALYTICS_FRONTEND_CONTAINER_PORT=%s\n' "$ANALYTICS_FRONTEND_CONTAINER_PORT"
    printf 'POSTGRES_DB=genieanalytics_history\n'
    printf 'POSTGRES_USER=analytics_history\n'
    printf 'POSTGRES_PASSWORD=%s\n' "$POSTGRES_PASSWORD"
    printf 'ANALYTICS_HISTORY_URL=%s\n' "$ANALYTICS_HISTORY_URL"
    printf 'MONGODB_DATABASE=%s\n' "$MONGODB_DATABASE"
    printf 'MONGODB_URI=%s\n' "$MONGODB_URI"
    printf 'MONGODB_URI_2=\n'
    printf 'MONGODB_DATABASE_2=\n'
    printf 'ANALYTICS_CONFIG_KEY=%s\n' "$ANALYTICS_CONFIG_KEY"
    printf 'ANALYTICS_INITIAL_ADMIN_PASSWORD=%s\n' "$ANALYTICS_INITIAL_ADMIN_PASSWORD"
    printf 'GENIEACS_NBI_URL=%s\n' "$GENIEACS_NBI_URL"
  } > "$TEMP_ENV"
  docker volume create "$HISTORY_VOLUME_NAME" >/dev/null
  install -o root -g root -m 0600 "$TEMP_ENV" "$ENV_FILE"
  rm -f "$TEMP_ENV" "$MONGO_BOOTSTRAP_ENV"
  TEMP_ENV=""
  MONGO_BOOTSTRAP_ENV=""
  trap - EXIT
  log "Configuração protegida criada em $ENV_FILE; analytics_ro foi criada com role read."
  log "Consulte ANALYTICS_INITIAL_ADMIN_PASSWORD em $ENV_FILE e altere a senha no primeiro acesso."
else
  chmod 0600 "$ENV_FILE"
  log "Ambiente existente preservado; contas e segredos MongoDB não foram alterados."
fi

# Migra configurações não secretas sem sobrescrever credenciais ou dados do usuário.
set_app_env "ANALYTICS_API_PORT" "$ANALYTICS_API_PORT"
set_app_env "ANALYTICS_API_BIND_HOST" "$DOCKER_GATEWAY"
set_app_env "ANALYTICS_UPSTREAM_HOST" "$DOCKER_GATEWAY"
PUBLIC_PORT="$(read_app_env ANALYTICS_HTTPS_PORT 2>/dev/null || read_app_env ANALYTICS_HTTP_BIND_PORT 2>/dev/null || true)"
[ -n "$PUBLIC_PORT" ] || PUBLIC_PORT="8030"
case "$PUBLIC_PORT" in *[!0-9]*|'') fail "ANALYTICS_HTTPS_PORT inválida em $ENV_FILE." ;; esac
set_app_env "ANALYTICS_HTTPS_PORT" "$PUBLIC_PORT"
set_app_env "ANALYTICS_TLS_ENABLED" "$ANALYTICS_TLS_ENABLED"
set_app_env "ANALYTICS_SSL_DIR" "$ANALYTICS_SSL_DIR"
set_app_env "ANALYTICS_SSL_HOST_ROOT" "$ANALYTICS_SSL_HOST_ROOT"
set_app_env "ANALYTICS_SSL_CERT_FILE" "$ANALYTICS_SSL_CERT_FILE"
set_app_env "ANALYTICS_SSL_KEY_FILE" "$ANALYTICS_SSL_KEY_FILE"
set_app_env "ANALYTICS_SERVER_NAME" "$ANALYTICS_SERVER_NAME"
set_app_env "ANALYTICS_FRONTEND_CONTAINER_PORT" "$ANALYTICS_FRONTEND_CONTAINER_PORT"

set_app_env HISTORY_VOLUME_NAME "$HISTORY_VOLUME_NAME"

UFW_STATUS=""
if command -v ufw >/dev/null 2>&1; then UFW_STATUS="$(ufw status 2>/dev/null || true)"; fi
if printf '%s\n' "$UFW_STATUS" | grep -qi '^Status: active'; then
  log "Liberando a API apenas para redes bridge do Docker no UFW."
  ufw allow from 172.16.0.0/12 to any port "$ANALYTICS_API_PORT" proto tcp comment 'GenieAnalytics Docker bridge' >/dev/null
  if [ "$ANALYTICS_TLS_ENABLED" = "true" ]; then
    ufw allow "$PUBLIC_PORT/tcp" comment 'GenieAnalytics HTTPS' >/dev/null
  else
    ufw allow "$PUBLIC_PORT/tcp" comment 'GenieAnalytics HTTP' >/dev/null
  fi
fi

if [ "$ANALYTICS_TLS_ENABLED" = "true" ] && [ "$ANALYTICS_SSL_HOST_ROOT" = "/etc/letsencrypt" ]; then
  CERTBOT_HOOK_DIR="/etc/letsencrypt/renewal-hooks/deploy"
  install -d -o root -g root -m 0755 "$CERTBOT_HOOK_DIR"
  install -o root -g root -m 0755 "$APP_DIR/deploy/certbot/50-genieanalytics-reload" "$CERTBOT_HOOK_DIR/50-genieanalytics-reload"
fi

log "Validando Compose."
docker compose --project-name genieanalytics-production --file "$APP_DIR/docker-compose.production.yml" --env-file "$ENV_FILE" config --quiet

log "Construindo e iniciando o Analytics."
if ! docker compose --project-name genieanalytics-production --file "$APP_DIR/docker-compose.production.yml" --env-file "$ENV_FILE" up -d --build; then
  log "O Compose retornou erro durante a inicialização; coletando diagnóstico sem mostrar o arquivo de segredos."
  docker compose --project-name genieanalytics-production --file "$APP_DIR/docker-compose.production.yml" --env-file "$ENV_FILE" ps -a || true
  log "Consulte os logs localmente como administrador."
  docker inspect --format '{{range .State.Health.Log}}{{printf "exit=%d output=%s\n" .ExitCode .Output}}{{end}}' genieanalytics-production-analytics-1 2>/dev/null || true
  exit 1
fi

BIND_PORT="$(read_app_env ANALYTICS_HTTPS_PORT 2>/dev/null || true)"
if [ -z "$BIND_PORT" ]; then BIND_PORT="8030"; fi
TLS_ENABLED="$(read_app_env ANALYTICS_TLS_ENABLED 2>/dev/null || true)"
if [ "$TLS_ENABLED" = "true" ]; then
  HEALTH_URL="https://127.0.0.1:$BIND_PORT/analytics/api/health"
  SCHEME="https"
else
  HEALTH_URL="http://127.0.0.1:$BIND_PORT/analytics/api/health"
  SCHEME="http"
fi
health_request() {
  if [ "$TLS_ENABLED" = "true" ]; then
    curl --insecure --fail --silent "$HEALTH_URL" >/dev/null
  else
    curl --fail --silent "$HEALTH_URL" >/dev/null
  fi
}
log "Aguardando o health endpoint."
for attempt in $(seq 1 60); do
  if health_request; then
    log "Analytics ativo em $SCHEME://127.0.0.1:$BIND_PORT/analytics/."
    exit 0
  fi
  sleep 2
done

log "A stack não ficou saudável; estado dos serviços:"
docker compose --project-name genieanalytics-production --file "$APP_DIR/docker-compose.production.yml" --env-file "$ENV_FILE" ps -a || true
log "Consulte os logs localmente como administrador."
log "Resultado recente do healthcheck da API:"
docker inspect --format '{{range .State.Health.Log}}{{printf "exit=%d output=%s\n" .ExitCode .Output}}{{end}}' genieanalytics-production-analytics-1 2>/dev/null || true
log "O health endpoint não respondeu. Corrija a causa exibida acima e execute o instalador novamente."
exit 1
