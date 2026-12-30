#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
commit="$(git rev-parse --verify --end-of-options "${1:-HEAD}^{commit}")"
git merge-base --is-ancestor "$commit" main || { echo 'Commit fora de main.' >&2; exit 1; }
exec python3 - "$commit" <<'PY'
import gzip, hashlib, io, json, re, subprocess, sys, tarfile
commit = sys.argv[1]
paths = [
    ".dockerignore", "LICENSE", "install.sh", "docker-compose.production.yml",
    "backend/Dockerfile", "backend/package.json", "backend/package-lock.json",
    "backend/src", "backend/vendor", "backend/scripts/migrate-login-lifecycle.mjs",
    "frontend/Dockerfile", "frontend/.npmrc", "frontend/index.html", "frontend/package*.json",
    "frontend/tsconfig*.json", "frontend/vite.config.ts", "frontend/src", "map-ui",
    "deploy/nginx", "deploy/certbot", "deploy/env.production.example", "docs/DEPLOY.md",
    ":(exclude)frontend/src/*.test.mjs",
]
archive = subprocess.check_output(["git","archive",commit,"--",*paths])
files = {}
with tarfile.open(fileobj=io.BytesIO(archive)) as src:
    for f in src:
        if f.isdir(): continue
        if not f.isfile() or re.search(r'(^|/)(node_modules|dist|\.env|\.cache|backups?)(/|$)|\.(key|pem|log|bson|dump|bak|gz|zip|sql)$', f.name):
            sys.exit("Entrada proibida no pacote: " + f.name)
        files[f.name] = src.extractfile(f).read()
version = json.loads(files["backend/package.json"])["version"]
for name, data in files.items():
    if name in ("frontend/package.json","map-ui/package.json","frontend/package-lock.json","backend/package-lock.json"):
        if json.loads(data)["version"] != version: sys.exit("Versão divergente em " + name)
if f'version: "{version}"'.encode() not in files['backend/src/server.mjs']:
    sys.exit("Versão da API divergente")
files['release.json'] = (json.dumps(dict(version=version, commit=commit, schema=1),sort_keys=True)+'\n').encode()
files['SHA256SUMS'] = ''.join(f'{hashlib.sha256(files[k]).hexdigest()}  {k}\n' for k in sorted(files)).encode()
prefix = f"GenieAnalytics-{version}-{commit[:12]}"
print(prefix, file=sys.stderr)
epoch = int(subprocess.check_output(["git","show","-s","--format=%ct",commit]))
with gzip.GzipFile(fileobj=sys.stdout.buffer,mode='wb',mtime=0,filename='') as gz, tarfile.open(fileobj=gz,mode='w|') as tar:
    for name, data in sorted(files.items()):
        f = tarfile.TarInfo(prefix+'/'+name)
        f.size, f.mtime = len(data), epoch
        f.mode = 0o755 if name.endswith('.sh') or name.startswith('deploy/certbot/') else 0o644
        tar.addfile(f,io.BytesIO(data))
PY
