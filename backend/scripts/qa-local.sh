#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
# No Debian, initdb e postgres ficam no diretório da versão.
if command -v pg_config >/dev/null; then
  PATH="$(pg_config --bindir):$PATH"
fi
missing=0
for tool in node unshare python3 mongod initdb postgres createdb chromium which; do
  command -v "$tool" >/dev/null || { echo "Ausente no PATH: $tool" >&2; missing=1; }
done
for module in fastify @fastify/static mongodb postgres playwright-core; do
  [[ -d node_modules/$module ]] || { echo "Ausente em backend/node_modules: $module" >&2; missing=1; }
done
[[ -f ../frontend/dist/index.html ]] || { echo "Frontend dist ausente" >&2; missing=1; }
if command -v unshare >/dev/null && ! unshare --map-current-user --net --keep-caps true; then
  echo "Namespace de rede DEV indisponível" >&2
  missing=1
fi
if (( EUID == 0 )); then echo "Execute sem root" >&2; missing=1; fi
git rev-parse HEAD
sha256sum scripts/qa-*.mjs src/*.mjs
if [[ -f ../frontend/dist/index.html ]]; then sha256sum ../frontend/dist/index.html; fi
(( missing == 0 )) || exit 1
env -i PATH="$PATH" LANG=C unshare --map-current-user --net --keep-caps python3 -I -c '
import fcntl, os, socket, struct
# Ativa apenas o loopback do novo namespace Linux antes de perder CAP_NET_ADMIN.
with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
    fcntl.ioctl(sock, 0x8914, struct.pack("16sH22x", b"lo", 1))
os.execvp("node", ["node", "scripts/qa-local.mjs"])
'
