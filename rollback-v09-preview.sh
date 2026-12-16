#!/usr/bin/env bash
set -Eeuo pipefail

BACKUP="${1:-}"
APP_DIR="${2:-/opt/genieacs/analytics}"
SERVICE="${3:-genieacs-analytics}"
[[ $EUID -eq 0 ]] || { echo 'ERRO: execute como root.' >&2; exit 1; }
[[ -d "$BACKUP" ]] || { echo "ERRO: backup não encontrado: $BACKUP" >&2; exit 1; }

restore_path() {
  local name="$1" target="$2"
  rm -rf -- "$target"
  [[ ! -e "$BACKUP/$name" ]] || cp -a -- "$BACKUP/$name" "$target"
}
restore_path frontend-src "$APP_DIR/frontend/src"
restore_path frontend-dist "$APP_DIR/frontend/dist"
restore_path frontend-node_modules "$APP_DIR/frontend/node_modules"
restore_path backend-src "$APP_DIR/backend/src"
restore_path backend-node_modules "$APP_DIR/backend/node_modules"
restore_path backend-vendor "$APP_DIR/backend/vendor"
for file in frontend-package.json frontend-package-lock.json backend-package.json backend-package-lock.json; do
  case "$file" in
    frontend-*) target="$APP_DIR/frontend/${file#frontend-}" ;;
    backend-*) target="$APP_DIR/backend/${file#backend-}" ;;
  esac
  if [[ -f "$BACKUP/$file" ]]; then cp -a -- "$BACKUP/$file" "$target"; else rm -f -- "$target"; fi
done
chown -R genieacs:genieacs "$APP_DIR/frontend" "$APP_DIR/backend" 2>/dev/null || true
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE"
echo "Rollback concluído a partir de $BACKUP"
