#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/genieacs/analytics}"
SERVICE="${SERVICE:-genieacs-analytics}"
BACKUP_ROOT="${BACKUP_ROOT:-/root/dashACS/backups}"
PORT="${PORT:-}"
PKG_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_ROOT/v0.9.0-preview-$STAMP"

read_service_env() {
  local key="$1" pid entry value=""
  [[ -n "${!key-}" ]] && return 0
  pid="$(systemctl show --property=MainPID --value "$SERVICE" 2>/dev/null || true)"
  [[ "$pid" =~ ^[1-9][0-9]*$ && -r "/proc/$pid/environ" ]] || return 0
  while IFS= read -r -d '' entry; do
    if [[ "$entry" == "$key="* ]]; then value="${entry#*=}"; fi
  done < "/proc/$pid/environ"
  [[ -z "$value" ]] || printf -v "$key" '%s' "$value"
}

[[ $EUID -eq 0 ]] || { echo 'ERRO: execute como root.' >&2; exit 1; }
[[ -d "$APP_DIR/frontend" && -d "$APP_DIR/backend/src" ]] || { echo "ERRO: aplicação não encontrada em $APP_DIR" >&2; exit 1; }
[[ -f "$PKG_DIR/frontend/src/CpeWorkspace.tsx" && -f "$PKG_DIR/backend/src/server.mjs" && -f "$PKG_DIR/backend/src/history.mjs" && -f "$PKG_DIR/backend/src/control.mjs" && -f "$PKG_DIR/backend/package-lock.json" && -d "$PKG_DIR/backend/vendor/postgres" ]] || { echo 'ERRO: pacote v0.9 incompleto.' >&2; exit 1; }
for key in APP_MODE MONGODB_URI MONGODB_DATABASE MONGODB_DATABASE_2 ANALYTICS_HISTORY_URL TLS_ENABLED PORT; do read_service_env "$key"; done
PORT="${PORT:-3080}"
[[ -n "${ANALYTICS_HISTORY_URL:-}" ]] || { echo 'ERRO: configure ANALYTICS_HISTORY_URL para PostgreSQL do Analytics.' >&2; exit 1; }
[[ -n "${MONGODB_URI:-}" ]] || { echo 'ERRO: MONGODB_URI não definida.' >&2; exit 1; }
[[ "${APP_MODE:-production}" == production ]] || { echo 'ERRO: pacote ACS exige APP_MODE=production.' >&2; exit 1; }
[[ "${MONGODB_DATABASE:-genieacs}" != *_dev && "${MONGODB_DATABASE_2:-}" != *_dev ]] || { echo 'ERRO: pacote ACS bloqueia databases GenieACS com sufixo _dev.' >&2; exit 1; }
HISTORY_DATABASE="${ANALYTICS_HISTORY_URL%%\?*}"
HISTORY_DATABASE="${HISTORY_DATABASE##*/}"
[[ "$HISTORY_DATABASE" != *_dev ]] || { echo 'ERRO: pacote ACS bloqueia PostgreSQL com sufixo _dev.' >&2; exit 1; }

mkdir -p "$BACKUP_ROOT" "$BACKUP"
for pair in \
  "frontend/src:frontend-src" "frontend/dist:frontend-dist" "frontend/node_modules:frontend-node_modules" \
  "backend/src:backend-src" "backend/node_modules:backend-node_modules" "backend/vendor:backend-vendor" \
  "frontend/package.json:frontend-package.json" "frontend/package-lock.json:frontend-package-lock.json" \
  "backend/package.json:backend-package.json" "backend/package-lock.json:backend-package-lock.json"; do
  source_path="${pair%%:*}"; backup_name="${pair#*:}"
  [[ ! -e "$APP_DIR/$source_path" ]] || cp -a -- "$APP_DIR/$source_path" "$BACKUP/$backup_name"
done

rollback_on_error() {
  local status=$?
  trap - ERR
  set +e
  echo 'Falha na atualização; restaurando o backup local...' >&2
  bash "$PKG_DIR/rollback-v09-preview.sh" "$BACKUP" "$APP_DIR" "$SERVICE"
  exit "$status"
}
trap rollback_on_error ERR

rm -rf "$APP_DIR/frontend/src" "$APP_DIR/backend/src" "$APP_DIR/backend/vendor"
cp -a "$PKG_DIR/frontend/src" "$APP_DIR/frontend/src"
cp -a "$PKG_DIR/backend/src" "$APP_DIR/backend/src"
cp -a "$PKG_DIR/backend/vendor" "$APP_DIR/backend/vendor"
cp -a "$PKG_DIR/frontend/package.json" "$APP_DIR/frontend/package.json"
cp -a "$PKG_DIR/frontend/package-lock.json" "$APP_DIR/frontend/package-lock.json"
cp -a "$PKG_DIR/backend/package.json" "$APP_DIR/backend/package.json"
cp -a "$PKG_DIR/backend/package-lock.json" "$APP_DIR/backend/package-lock.json"

cd "$APP_DIR/backend"
npm ci --omit=dev
cd "$APP_DIR/frontend"
npm ci
npm run build
chown -R genieacs:genieacs "$APP_DIR/frontend" "$APP_DIR/backend"
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE"
PROTOCOL=https
[[ "${TLS_ENABLED:-true}" != false ]] || PROTOCOL=http
HEALTH_BODY=''
for attempt in $(seq 1 30); do
  if HEALTH_BODY="$(curl --fail --silent --show-error --insecure --connect-timeout 3 "$PROTOCOL://127.0.0.1:$PORT/analytics/api/health" 2>/dev/null)" && [[ "$HEALTH_BODY" == *'"history":"postgresql-connected"'* ]]; then break; fi
  sleep 1
done
[[ "$HEALTH_BODY" == *'"history":"postgresql-connected"'* ]]
curl --fail --silent --show-error --insecure --connect-timeout 5 "$PROTOCOL://127.0.0.1:$PORT/analytics/" -o /dev/null
trap - ERR

echo 'GenieACS Analytics v0.9.0-preview instalado.'
echo "Backup: $BACKUP"
echo "Rollback: bash $PKG_DIR/rollback-v09-preview.sh '$BACKUP' '$APP_DIR' '$SERVICE'"
echo "Verificação HTTP: $PROTOCOL://127.0.0.1:$PORT/analytics/"
echo 'Banco de controle e histórico: PostgreSQL; banco GenieACS em leitura.'
