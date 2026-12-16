#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
state=/var/lib/analytics-qa
secrets=$state/runtime.env
case "${1:-}" in
  init)
    mkdir -p -m 700 "$state"
    tmp=$(mktemp "$state/env.XXXXXXXX")
    trap 'rm -f "$tmp"' EXIT
    declare -A generated
    for key in ROOT_USER ROOT_PASS READER READ_PASS PG_USER PG_PASS ADMIN_PASS KEY; do
      value=$(openssl rand -hex 24)
      generated[$key]="q$value"
      printf 'QA_%s=%s\n' "$key" "${generated[$key]}" >> "$tmp"
    done
    write_uri() {
      printf 'QA_%s=%s://%s:%s@%s\n' "$1" "$2" "${generated[$3]}" "${generated[$4]}" "$5" >> "$tmp"
    }
    write_uri MONGO_URI mongodb READER READ_PASS mongo/fleet_dev
    write_uri HISTORY_URL postgresql PG_USER PG_PASS history-db/history_dev
    printf '%s\n' 'QA_COOKIE_SECURE=false' >> "$tmp"
    ln "$tmp" "$secrets"
    exit ;;
  stage|check|switch|rollback) ;;
  *) echo 'qa-runtime.sh init|stage|check|switch|rollback' >&2; exit 2 ;;
esac
[[ -r $secrets && $PWD == "$state/releases/"* && ${PWD##*/} =~ ^[0-9a-f]{40}$ ]] || exit 1
port=18031
compose() {
  env -i PATH="$PATH" HOME="$HOME" QA_REV="${PWD##*/}" QA_PORT="$port" COMPOSE_PARALLEL_LIMIT=1 \
    docker compose --env-file "$secrets" -p analytics-qa -f deploy/compose.qa.yml "$@"
}
verify() {
  curl -fsS --retry 6 --retry-connrefused --max-time 10 "http://127.0.0.1:$port/analytics/" | grep -q 'type="module"' || return 1
  compose exec -T analytics node smoke.mjs
}
move_ui() {
  port=$1
  compose up -d --no-deps --no-build --pull never frontend && verify
}
case "$1" in
  stage)
    if [[ -r /sys/fs/cgroup/memory.max ]]; then
      limit=$(cat /sys/fs/cgroup/memory.max)
      if [[ $limit != max ]] && (( limit < 2898 * 1024 * 1024 )); then
        echo 'Memória inferior à soma dos limites QA.' >&2
        exit 1
      fi
    fi
    active=$(compose ps -q frontend)
    [[ -z $active ]] || { echo 'Frontend QA já ativo.' >&2; exit 1; }
    compose config --quiet
    compose build analytics
    compose build frontend
    compose up -d --no-build --pull missing
    verify ;;
  check)
    [[ ${2:-} != live ]] || port=8031
    verify ;;
  switch)
    verify
    listeners=$(ss -H -ltn 'sport = :8031')
    [[ -z $listeners ]] || exit 1
    move_ui 8031 || { move_ui 18031; exit 1; } ;;
  rollback) move_ui 18031 ;;
esac
