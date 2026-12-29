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
[ -f "$SOURCE_DIR/docker-compose.prod.yml" ] || fail "docker-compose.prod.yml não existe na origem do clone."

if [ "$SOURCE_DIR" != "$APP_DIR" ]; then
  log "Copiando apenas os arquivos do projeto para $APP_DIR; os dados do GenieACS ficam no lugar."
  install -d -o root -g root -m 0755 "$APP_DIR"
  tar --no-same-owner -C "$SOURCE_DIR" --exclude=.git --exclude=.env --exclude=node_modules --exclude=dist -cf - . |
    tar --no-same-owner -C "$APP_DIR" -xf -
fi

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

  API_BIND_HOST="$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')"
  [ -n "$API_BIND_HOST" ] || fail "Não foi possível obter o gateway da rede bridge do Docker."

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
  if MONGO_BOOTSTRAP_RESULT="$(docker run --rm --network host --env-file "$MONGO_BOOTSTRAP_ENV" mongo:7 mongosh --nodb --quiet <<'MONGOJS'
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
)"; then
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
    printf 'ANALYTICS_HTTP_BIND_PORT=8030\n'
    printf 'ANALYTICS_API_BIND_HOST=%s\n' "$API_BIND_HOST"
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
  install -o root -g root -m 0600 "$TEMP_ENV" "$ENV_FILE"
  rm -f "$TEMP_ENV" "$MONGO_BOOTSTRAP_ENV"
  TEMP_ENV=""
  MONGO_BOOTSTRAP_ENV=""
  trap - EXIT
  log "Configuração protegida criada em $ENV_FILE; analytics_ro foi criada com role read."
  log "Senha inicial do admin (exibida uma vez): $ANALYTICS_INITIAL_ADMIN_PASSWORD"
else
  chmod 0600 "$ENV_FILE"
  log "Ambiente existente preservado; contas e segredos MongoDB não foram alterados."
fi

log "Validando Compose."
docker compose --project-name genieanalytics-production --file "$APP_DIR/docker-compose.prod.yml" --env-file "$ENV_FILE" config --quiet

log "Construindo e iniciando o Analytics."
docker compose --project-name genieanalytics-production --file "$APP_DIR/docker-compose.prod.yml" --env-file "$ENV_FILE" up -d --build

BIND_PORT="$(awk -F= '$1 == "ANALYTICS_HTTP_BIND_PORT" { print $2 }' "$ENV_FILE")"
if [ -z "$BIND_PORT" ]; then BIND_PORT="8030"; fi
log "Aguardando o health endpoint."
for attempt in $(seq 1 60); do
  if curl --fail --silent "http://127.0.0.1:$BIND_PORT/analytics/api/health" >/dev/null; then
    log "Analytics ativo em http://127.0.0.1:$BIND_PORT/analytics/."
    log "Use o proxy HTTPS existente para acesso externo."
    exit 0
  fi
  sleep 2
done

log "O health endpoint não respondeu. Consulte docker compose ps e os logs do serviço analytics."
exit 1
