#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
commit="$(git rev-parse --verify --end-of-options "${1:-HEAD}^{commit}")"
git merge-base --is-ancestor "$commit" main || { echo 'O commit deve pertencer à main.' >&2; exit 1; }
git cat-file -e "$commit:docker-compose.production.yml"
git cat-file -e "$commit:install.sh"
printf 'GenieAnalytics %s\n' "$commit" >&2
git archive --format=tar --prefix="GenieAnalytics-$commit/" "$commit" -- \
  .dockerignore LICENSE README.md install.sh docker-compose.production.yml backend frontend map-ui \
  deploy/nginx deploy/certbot deploy/env.production.example docs/DEPLOY.md \
  ':(exclude)backend/test' ':(exclude)backend/scripts/qa-flow.mjs' ':(exclude)frontend/test' \
  ':(exclude)frontend/src/*.test.mjs' | gzip -n -9
