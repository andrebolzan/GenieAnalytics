#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/genieacs/analytics}"
SERVICE="${SERVICE:-genieacs-analytics}"
BACKUP_ROOT="${BACKUP_ROOT:-/root/dashACS/backups}"
PKG_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_ROOT/v0.8.0-preview-$STAMP"

[[ $EUID -eq 0 ]] || { echo 'ERRO: execute como root.' >&2; exit 1; }
[[ -d "$APP_DIR/frontend" && -d "$APP_DIR/backend/src" ]] || { echo "ERRO: aplicação não encontrada em $APP_DIR" >&2; exit 1; }
[[ -f "$PKG_DIR/frontend/src/CpeWorkspace.tsx" && -f "$PKG_DIR/backend/src/server.mjs" && -f "$PKG_DIR/backend/src/history.mjs" ]] || { echo 'ERRO: pacote incompleto.' >&2; exit 1; }

mkdir -p "$BACKUP"
cp -a "$APP_DIR/frontend/src" "$BACKUP/frontend-src"
[[ ! -d "$APP_DIR/frontend/dist" ]] || cp -a "$APP_DIR/frontend/dist" "$BACKUP/frontend-dist"
cp -a "$APP_DIR/backend/src/server.mjs" "$BACKUP/server.mjs"
cp -a "$APP_DIR/backend/src/auth.mjs" "$BACKUP/auth.mjs"
[[ ! -f "$APP_DIR/backend/src/history.mjs" ]] || cp -a "$APP_DIR/backend/src/history.mjs" "$BACKUP/history.mjs"

restore() {
  set +e
  echo 'Falha na atualização. Restaurando os arquivos e o build anteriores...' >&2
  rm -rf "$APP_DIR/frontend/src" "$APP_DIR/frontend/dist"
  cp -a "$BACKUP/frontend-src" "$APP_DIR/frontend/src"
  [[ ! -d "$BACKUP/frontend-dist" ]] || cp -a "$BACKUP/frontend-dist" "$APP_DIR/frontend/dist"
  cp -a "$BACKUP/server.mjs" "$APP_DIR/backend/src/server.mjs"
  cp -a "$BACKUP/auth.mjs" "$APP_DIR/backend/src/auth.mjs"
  if [[ -f "$BACKUP/history.mjs" ]]; then cp -a "$BACKUP/history.mjs" "$APP_DIR/backend/src/history.mjs"; else rm -f "$APP_DIR/backend/src/history.mjs"; fi
  chown -R genieacs:genieacs "$APP_DIR/frontend/src" "$APP_DIR/frontend/dist" "$APP_DIR/backend/src/server.mjs" "$APP_DIR/backend/src/auth.mjs" 2>/dev/null
  [[ ! -f "$APP_DIR/backend/src/history.mjs" ]] || chown genieacs:genieacs "$APP_DIR/backend/src/history.mjs" 2>/dev/null
  systemctl restart "$SERVICE"
}
trap restore ERR

rm -rf "$APP_DIR/frontend/src"
cp -a "$PKG_DIR/frontend/src" "$APP_DIR/frontend/src"
install -m 0644 "$PKG_DIR/backend/src/server.mjs" "$APP_DIR/backend/src/server.mjs"
install -m 0644 "$PKG_DIR/backend/src/auth.mjs" "$APP_DIR/backend/src/auth.mjs"
install -m 0644 "$PKG_DIR/backend/src/history.mjs" "$APP_DIR/backend/src/history.mjs"

cd "$APP_DIR/frontend"
npm run build
chown -R genieacs:genieacs "$APP_DIR/frontend/src" "$APP_DIR/frontend/dist" "$APP_DIR/backend/src/server.mjs" "$APP_DIR/backend/src/auth.mjs" "$APP_DIR/backend/src/history.mjs"
systemctl restart "$SERVICE"
sleep 2
systemctl is-active --quiet "$SERVICE"
curl --fail --silent --show-error --insecure --connect-timeout 5 "https://127.0.0.1:${PORT:-3080}/analytics/" -o /dev/null
curl --fail --silent --show-error --insecure --connect-timeout 5 "https://127.0.0.1:${PORT:-3080}/analytics/api/health" | grep -q '"status":"ok"'
trap - ERR

echo 'GenieACS Analytics v0.8.0-preview instalado.'
echo "Backup: $BACKUP"
echo "Verificação HTTP: https://127.0.0.1:${PORT:-3080}/analytics/"
echo 'Contas e senhas existentes foram preservadas.'
echo 'CPU usa dados que a CPE efetivamente reporta; mapa/localizações ficam no banco de controle do Analytics.'
