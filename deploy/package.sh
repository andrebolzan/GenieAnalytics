#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
commit="$(git rev-parse --verify --end-of-options "${1:-HEAD}^{commit}")"
git merge-base --is-ancestor "$commit" main || { echo 'Commit fora de main.' >&2; exit 1; }
exec python3 - "$commit" <<'PY'
import gzip, hashlib, io, json, re, subprocess, sys, tarfile, tempfile
from pathlib import Path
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
# BuildKit recebe apenas o conteúdo do commit selecionado. Reserve stdout para o pacote.
platform = subprocess.check_output(["docker","version","--format","{{.Server.Os}}/{{.Server.Arch}}"],text=True).strip()
ids = {}
with tempfile.TemporaryDirectory() as tmp:
    for service, directory in (("analytics","backend"),("frontend","frontend")):
        iid = Path(tmp)/service
        subprocess.run(["docker","buildx","build","--load","--platform",platform,"--iidfile",str(iid),
            "--label","org.opencontainers.image.version="+version,
            "--label","org.opencontainers.image.revision="+commit,
            "-f",directory+"/Dockerfile","-"],input=archive,stdout=sys.stderr,check=True)
        ids[service] = iid.read_text().strip()
# Exportar por ID evita substituir tags do servidor durante o load.
images = tempfile.TemporaryFile()
subprocess.run(["docker","image","save",*ids.values()],stdout=images,check=True)
image_size = images.tell()
images.seek(0)
image_digest = hashlib.file_digest(images,"sha256").hexdigest()
images.seek(0)
release = dict(version=version, commit=commit, schema=1, ids=ids, platform=platform)
files['release.json'] = (json.dumps(release,sort_keys=True)+'\n').encode()
digests = {k:hashlib.sha256(data).hexdigest() for k,data in files.items()}
digests["images.tar"] = image_digest
files['SHA256SUMS'] = ''.join(f'{digests[k]}  {k}\n' for k in sorted(digests)).encode()
prefix = f"GenieAnalytics-{version}-{commit[:12]}"
print(prefix, file=sys.stderr)
epoch = int(subprocess.check_output(["git","show","-s","--format=%ct",commit]))
with gzip.GzipFile(fileobj=sys.stdout.buffer,mode='wb',mtime=0,filename='') as gz, tarfile.open(fileobj=gz,mode='w|') as tar:
    for name, data in sorted(files.items()):
        f = tarfile.TarInfo(prefix+'/'+name)
        f.size, f.mtime = len(data), epoch
        f.mode = 0o755 if name.endswith('.sh') or name.startswith('deploy/certbot/') else 0o644
        tar.addfile(f,io.BytesIO(data))
    f = tarfile.TarInfo(prefix+'/images.tar')
    f.size, f.mtime = image_size, epoch
    tar.addfile(f,images)
PY
