#!/usr/bin/env bash
set -Eeuo pipefail
usage() {
  cat <<'HELP'
GenieAnalytics | Debian 13
  ./install.sh install    Instalar o pacote em servidor novo ou verificar a mesma versão
  ./install.sh update     Validar, importar e trocar apenas API e frontend
  ./install.sh rollback   Retornar à versão anterior preservada
  ./install.sh status     Consultar versões, imagens, volume e saúde
  ./install.sh check      Conferir pacote, ambiente e compatibilidade sem implantar
  ./install.sh --help     Mostrar esta ajuda
HELP
}
case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  install|update|rollback|status|check) [[ $# == 1 ]] || exit 2 ;;
  *) usage >&2; exit 2 ;;
esac
log() { printf '[genieanalytics] %s\n' "$*"; }
fail() { log "$*" >&2; exit 1; }
. /etc/os-release
[[ "$ID" == debian && "$VERSION_ID" == 13 ]] || fail "Requer Debian 13."
if (( EUID != 0 )) && [[ -z "${GA_TEST_ROOT:-}" ]]; then
  exec sudo -- "$(readlink -f "$0")" "$@"
fi
install_docker() {
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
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

if [[ "$1" == install && -z "${GA_TEST_ROOT:-}" && ! -f /etc/genieanalytics/production.env ]]; then
  (cd "$(dirname "$0")" && sha256sum --check --strict --quiet SHA256SUMS)
  if ! command -v python3 >/dev/null || ! command -v curl >/dev/null || ! command -v openssl >/dev/null; then
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y python3 curl openssl
  fi
  install_docker
fi
exec python3 -I - "$(readlink -f "$0")" "$1" <<'PY'
import fcntl, hashlib, json, os, re, secrets, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode, unquote

script, action = Path(sys.argv[1]), sys.argv[2]
source = script.parent
os.umask(0o077)
root = Path(os.environ.get("GA_TEST_ROOT") or "/").resolve()
lab = "GA_TEST_ROOT" in os.environ
project = "genieanalytics-production"
if lab:
    if os.geteuid() == 0 or not re.fullmatch(r"/tmp/ga-test-[a-z0-9]+",str(root)) or root.stat().st_uid != os.getuid():
        sys.exit("Raiz de teste inválida")
    project = root.name
app = root/"opt/genieanalytics"
conf = root/"etc/genieanalytics/production.env"
state = root/"var/lib/genieanalytics"
active, pending = state/"active.json", state/"pending.json"
compose_name = "docker-compose.production.yml"
services = ("analytics", "frontend")
default_volume = project + "_history_data"
environment = {k:os.environ[k] for k in ("HOME","PATH","LANG") if k in os.environ}
environment["COMPOSE_DISABLE_ENV_FILE"] = "1"
environment["DOCKER_HOST"] = "unix:///var/run/docker.sock"

def require(ok, reason):
    if not ok: raise RuntimeError(reason)

def run(*args, data=None, env=None, stream=False, timeout=90):
    result = subprocess.run(args,input=data,text=True,env=environment | (env or {}),
        stdout=None if stream else subprocess.PIPE,timeout=timeout)
    require(result.returncode == 0, f"Falha em {args[0]} {args[1]} (código {result.returncode})")
    return (result.stdout or "").strip()

def docker(*args, **kw):
    return run("docker",*args,**kw)

def write(path, content, mode=0o600):
    path.parent.mkdir(parents=True,exist_ok=True)
    if isinstance(content,dict): content = json.dumps(content,sort_keys=True)+"\n"
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False,mode="w") as tmp:
        tmp.write(content)
        os.fchmod(tmp.fileno(),mode)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name,path)

def read(path):
    return json.loads(path.read_text())

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()

def version_key(v):
    match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)(?:-(preview|rc)(?:\.(\d+))?)?",v)
    require(match, "Versão inválida: "+v)
    return (*map(int,match.groups()[:3]),{"preview":0,"rc":1,None:2}[match[4]],int(match[5] or 0))

def package():
    manifest = source/"SHA256SUMS"
    require(manifest.is_file() and not manifest.is_symlink(), "Use um pacote extraído e verificado.")
    entries = {}
    for line in manifest.read_text().splitlines():
        match = re.fullmatch(r"([a-f0-9]{64})  ([\w./@-]+)",line)
        require(match and match[2] not in entries,"Manifesto inválido")
        entries[match[2]] = match[1]
    files = {}
    for path in source.rglob("*"):
        require(not path.is_symlink(),"Link não permitido no pacote")
        if path.is_dir() or path == manifest: continue
        require(path.is_file(),"Tipo de arquivo proibido")
        files[str(path.relative_to(source))] = digest(path)
    require(files == entries,"Integridade SHA-256 inválida ou arquivos extras")
    r = read(source/"release.json")
    version_key(r["version"])
    require(re.fullmatch("[0-9a-f]{40}",r["commit"]), "Commit inválido")
    require(all(s+".tar" in files for s in services)
        and all(set(r[k])==set(services) and len(set(r[k].values()))==len(services)
            and all(re.fullmatch(r"sha256:[a-f0-9]{64}",v) for v in r[k].values()) for k in ("ids","oci_ids")),
        "Pacote sem imagens válidas")
    require(r["platform"] == docker("version","--format","{{.Server.Os}}/{{.Server.Arch}}"),
        "Plataforma Docker incompatível")
    for directory in ("frontend","backend","map-ui"):
        require(read(source/directory/"package.json")["version"] == r["version"],"Versões divergentes")
    # Contrato revisado. Uma mudança de migração exige nova análise explícita.
    require(r["schema"] == 1 and
        files["backend/src/server.mjs"] == "a3c09882cf6b8dea79baa3d039f315e76aa802ccba547e7d92436d6b6cc18c9f" and
        files["backend/src/equipment-catalog.mjs"] == "1c00dea6b1025a24c87114f0b47fda1392b0edef326d01bf1bac4cd438ee1a29" and
        files["backend/src/nbi-audit.mjs"] == "541974af1611e50855219f48706d1d7cdf5b917e4d69072d8a65cf0af47c0674" and
        files["backend/src/history.mjs"] == "8f70ce378d5603b9b315bee75fe8cee027b63484e6d4ff3f0f474fcff97c51ad" and
        files["backend/src/control.mjs"] == "606b4f883594b7a440af908aa1e1c983af8f5f25b4cf9fbfef4f1c43f984527f",
        "Migração não homologada. Pare e solicite autorização específica.")
    print("Pacote íntegro",r["version"],r["commit"],flush=True)
    text=(source/compose_name).read_text()
    for service, variable in (("analytics","GA_BACKEND_IMAGE"),("frontend","GA_FRONTEND_IMAGE")):
        text=text.replace("${"+variable+":?Use install.sh}",image_tags(r)[service])
    r.update(compose=text,manifest=digest(manifest),nbi_audit=True,catalog=True)
    return r

def envfile(path):
    pairs = {}
    for line in path.read_text().splitlines():
        key, _, value = line.strip().removeprefix("export ").partition("=")
        if re.fullmatch("[A-Z0-9_]+",key): pairs[key] = value.strip().strip("\"'")
    return pairs

def container(service, required=True):
    ids = docker("ps","-aq","--filter","label=com.docker.compose.project="+project,
                 "--filter","label=com.docker.compose.service="+service).split()
    if not ids and not required: return None
    require(len(ids)==1,"Esperado exatamente um container de "+service)
    return json.loads(docker("inspect",ids[0]))[0]

def history():
    db = container("history-db")
    mounts = [m for m in db["Mounts"] if m["Destination"]=="/var/lib/postgresql/data" and m["Type"]=="volume"]
    require(len(mounts)==1 and db["State"].get("Health",{}).get("Status")=="healthy","PostgreSQL ou volume indisponível")
    return db["Id"],mounts[0]["Name"]

def check_schema(require_nbi=False,require_catalog=False):
    cid,volume = history()
    sql = r"""
    SET statement_timeout='10s';
    SHOW server_version_num;
    SELECT md5(string_agg(concat_ws(':',table_name,column_name,udt_name,is_nullable),',' ORDER BY table_name COLLATE "C",column_name COLLATE "C"))
      FROM information_schema.columns WHERE table_schema='public'
      AND (table_name LIKE 'cpe\_%' OR table_name LIKE 'app\_%' OR table_name IN ('mongo_connections','saved_reports'));
    SELECT coalesce(md5(string_agg(concat_ws(':',table_name,column_name,udt_name,is_nullable),',' ORDER BY column_name COLLATE "C")),'absent')
      FROM information_schema.columns WHERE table_schema='public' AND table_name='nbi_operations';
    SELECT coalesce(md5(string_agg(concat_ws(':',table_name,column_name,udt_name,is_nullable),',' ORDER BY column_name COLLATE "C")),'absent')
      FROM information_schema.columns WHERE table_schema='public' AND table_name='equipment_changes';
    SELECT migration_key FROM app_migrations ORDER BY migration_key;
    """
    rows = docker("exec","-i","-e","PGOPTIONS=-c default_transaction_read_only=on",cid,"sh","-c",
        'exec psql -qXAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"', data=sql).splitlines()
    keys={"cpe-history-device-id-to-sn-v1","cpe-snapshot-safe-fields-v1","mongo-control-to-postgresql-v1"}
    catalog = "equipment-catalog-v1" in rows[4:]
    require(len(rows)>=4 and rows[3]==("458b6817b0cc59b50196de3630cee700" if catalog else "absent")
        and (catalog or not require_catalog),"Tabela e marcador de catálogo incompatíveis")
    if not catalog: print("Migração aditiva equipment-catalog-v1 pendente.")
    audit = "nbi-operations-v1" in rows[4:]
    require(len(rows)>=3 and rows[2]==("fe95780f3262935e914531efe93dfb3a" if audit else "absent")
        and (audit or not require_nbi),"Tabela e marcador de auditoria NBI incompatíveis")
    if not audit: print("Migração aditiva nbi-operations-v1 pendente. A implantação requer autorização.")
    require(rows[0].startswith("16") and rows[1]=="436d66157411658bc047d1a47ee83338"
        and keys <= set(rows[4:]) <= keys | {"login-only-lifecycle-v1","nbi-operations-v1","equipment-catalog-v1"},
        "Esquema ou migrações incompatíveis. Interrompido. Solicite autorização específica antes de migrar.")
    print("PostgreSQL",rows[0],"volume",volume,"esquema 1 compatível")
    return cid,volume

def image_tags(r):
    return {s:f"{project}-{s}:{r['version']}-{r['commit']}" for s in services}

def compose(r,*args,**kw):
    images=r["images"]
    env = r["settings"] | {"GA_BACKEND_IMAGE":images["analytics"],"GA_FRONTEND_IMAGE":images["frontend"],
                          "HISTORY_VOLUME_NAME":r["volume"]}
    # Compose antigo de PRD usa :latest. A sobreposição fixa as imagens preservadas.
    overrides = {"services":{s:{"image":images[s]} for s in services},
                 "volumes":{"history_data":{"external":True,"name":r["volume"]}}}
    base = source/compose_name
    if source!=app and (source/"release.json").is_file() and read(source/"release.json")["commit"]==r["commit"]:
        flags=["-f",str(base)]
    elif (app/compose_name).is_file() and (app/compose_name).read_text()==r["compose"]:
        flags=["-f",str(app/compose_name)]
    else:
        base=state/"switch.yml"
        write(base,r["compose"])
        flags=["-f",str(base)]
    flags.extend(["-f","-"])
    if lab: flags.extend(["-f",str(root/"isolation.yml")])
    return docker("compose","-p",project,"--env-file",str(conf),*flags,*args,
                  env=env,data=json.dumps(overrides),**kw)

def validate_config(r):
    require(conf.is_file() and not conf.is_symlink() and not (conf.stat().st_mode & 0o077),
            "production.env ausente ou sem proteção 0600")
    require(digest(conf)==r["env_hash"],"production.env mudou. Confira a configuração antes de continuar.")
    cfg=json.loads(compose(r,"config","--format","json"))
    svc=cfg["services"]
    require(cfg["volumes"]["history_data"]["name"]==r["volume"],"Volume do Compose divergente")
    api=svc["analytics"]["environment"]
    require(api["APP_MODE"]=="production" and all(api.get(k) for k in
        ("MONGODB_URI","MONGODB_DATABASE","ANALYTICS_HISTORY_URL","ANALYTICS_CONFIG_KEY")),"Configuração da API incompleta")
    pg=urlsplit(api["ANALYTICS_HISTORY_URL"])
    pg_env=svc["history-db"]["environment"]
    require(pg.hostname==("history-db" if lab else "127.0.0.1") and pg.port==(5432 if lab else 5434)
        and unquote(pg.path[1:])==pg_env["POSTGRES_DB"] and unquote(pg.username or "")==pg_env["POSTGRES_USER"]
        and unquote(pg.password or "")==pg_env["POSTGRES_PASSWORD"],"Destino PostgreSQL divergente")
    if r["settings"]["ANALYTICS_TLS_ENABLED"]=="true":
        tls=r["settings"]
        cert=Path(tls["ANALYTICS_SSL_DIR"])/tls["ANALYTICS_SSL_CERT_FILE"]
        key=Path(tls["ANALYTICS_SSL_DIR"])/tls["ANALYTICS_SSL_KEY_FILE"]
        require(cert.is_file() and key.is_file(),"Certificado ou chave ausente")
        run("openssl","x509","-in",str(cert),"-noout","-checkend","0")
        require(run("openssl","x509","-in",str(cert),"-pubkey","-noout") ==
                run("openssl","pkey","-in",str(key),"-pubout","-passin","pass:"),"Par TLS divergente")
    return api

def settings():
    e=envfile(conf)
    tls=e.get("ANALYTICS_TLS_ENABLED","true")
    host=e.get("ANALYTICS_API_BIND_HOST","172.17.0.1")
    return dict(ANALYTICS_API_BIND_HOST=host, ANALYTICS_API_PORT=e.get("ANALYTICS_API_PORT","3085"),
        ANALYTICS_UPSTREAM_HOST=e.get("ANALYTICS_UPSTREAM_HOST",host),
        ANALYTICS_HTTPS_PORT=e.get("ANALYTICS_HTTPS_PORT","8030"),
        ANALYTICS_FRONTEND_CONTAINER_PORT=e.get("ANALYTICS_FRONTEND_CONTAINER_PORT","443" if tls=="true" else "80"),
        ANALYTICS_TLS_ENABLED=tls, ANALYTICS_SSL_HOST_ROOT=e.get("ANALYTICS_SSL_HOST_ROOT","/etc/letsencrypt"),
        ANALYTICS_SSL_DIR=e.get("ANALYTICS_SSL_DIR","/etc/letsencrypt/live/acs.fixfibra.net.br"),
        ANALYTICS_SERVER_NAME=e.get("ANALYTICS_SERVER_NAME","acs.fixfibra.net.br"),
        ANALYTICS_SSL_CERT_FILE=e.get("ANALYTICS_SSL_CERT_FILE","fullchain.pem"),
        ANALYTICS_SSL_KEY_FILE=e.get("ANALYTICS_SSL_KEY_FILE","privkey.pem"))

def legacy():
    api,web=map(container,services)
    v=json.loads(docker("exec",api["Id"],"cat","package.json"))["version"]
    hashes=docker("exec",api["Id"],"sha256sum","src/history.mjs","src/control.mjs","src/server.mjs")
    known=[line.split()[0] for line in hashes.splitlines()]
    require(v=="0.21.0-preview" and known in [
        ["167d51656abc0168e60e2d21da1ba1bbac2543d308dea2c47c4f46378bfadad0",
         "5c3146c152a0d39c8ff72fb93125bd7a34d9baacabb3685700de32e99c50e836",
         "dc64f2a8b51eb5ea4a974e5f87c4537b733c2259ad7341d70bf02de3796a8831"],
        ["c2ff443fdbd54b61f91c8492ea2dc21f181fe6bade649231f33e15da04188218",
         "606b4f883594b7a440af908aa1e1c983af8f5f25b4cf9fbfef4f1c43f984527f",
         "397649fd451ce7a606c9af6244e835ead537bbaef3c8badb9236f342f37bbe96"]],
        "Origem não homologada. Verifique versão e migrações antes de autorizar.")
    opts=settings()
    ports=web["NetworkSettings"]["Ports"]
    bindings=[(p.split("/")[0],item["HostPort"]) for p,list_ in ports.items() for item in list_ or []]
    require(len(set(bindings))==1,"Mapeamento da porta web ambíguo")
    internal,external=bindings[0]
    opts.update(ANALYTICS_HTTPS_PORT=external,ANALYTICS_FRONTEND_CONTAINER_PORT=internal,
                ANALYTICS_TLS_ENABLED="true" if internal=="443" else "false")
    ids={s:c["Image"] for s,c in zip(services,(api,web))}
    return dict(version=v,commit="legacy-"+ids["analytics"][7:19],schema=1,ids=ids,
        env_hash=digest(conf),volume=history()[1],compose=(app/compose_name).read_text(),
        images={s:project+"-"+s+":previous-"+ids[s][7:] for s in services},settings=opts)

def inspect_live(r):
    require(digest(conf)==r["env_hash"],"production.env foi alterado. Reconcilie as configurações.")
    require(history()[1]==r["volume"],"Volume montado diverge da versão instalada")
    for s in services:
        c=container(s)
        require(c["Image"]==r["ids"][s] and c["State"].get("Health",{}).get("Status")=="healthy",
                f"{s} divergente ou não saudável")
    web=r["settings"]
    tls=web["ANALYTICS_TLS_ENABLED"]=="true"
    port=web["ANALYTICS_HTTPS_PORT"]
    host=web["ANALYTICS_SERVER_NAME"] if tls else "127.0.0.1"
    scheme="https" if tls else "http"
    opts=["-fsS","--max-time","8","--noproxy","*","--resolve",f"{host}:{port}:127.0.0.1"]
    if lab and tls: opts.extend(["--cacert",str(root/"certs/fullchain.pem")])
    url=f"{scheme}://{host}:{port}/analytics/"
    require('id="root"' in run("curl",*opts,url),"SPA indisponível")
    h=json.loads(run("curl",*opts,url+"api/health"))
    require(h.get("status")=="ok" and h.get("database")=="connected" and h.get("history")=="postgresql-connected",
            "Falha na saúde da API, do MongoDB ou do PostgreSQL")
    print(f"Saúde OK: {url} MongoDB e PostgreSQL conectados",flush=True)

def load_images(r):
    for s in services:
        docker("image","load","--input",str(source/(s+".tar")),stream=True,timeout=600)
        # Docker clássico identifica a configuração. O containerd usa o manifesto OCI.
        local=set(docker("image","ls","-a","-q","--no-trunc").split())
        matches={r["ids"][s],r["oci_ids"][s]} & local
        require(len(matches)==1,"ID da imagem ausente ou ambíguo: "+s)
        r["ids"][s]=matches.pop()
        image=json.loads(docker("image","inspect",r["ids"][s]))[0]
        labels=image["Config"].get("Labels") or {}
        require(image["Id"]==r["ids"][s] and image["Os"]+"/"+image["Architecture"]==r["platform"]
            and labels.get("org.opencontainers.image.version")==r["version"]
            and labels.get("org.opencontainers.image.revision")==r["commit"],
            "Imagem incompatível: "+s)
    require(package()["manifest"]==r["manifest"],"Pacote alterado durante a importação")
    preserve(r)

def preserve(r):
    for s in services:
        docker("image","tag",r["ids"][s],r["images"][s])

def activate(r):
    for s in services:
        require(docker("image","inspect",r["images"][s],"--format","{{.Id}}")==r["ids"][s],
                "Imagem ausente ou divergente: "+s)
    validate_config(r)
    before=history()
    start=time.monotonic()
    compose(r,"up","-d","--no-build","--pull","never","--no-deps","--wait","--wait-timeout","90",
            *services,stream=True,timeout=150)
    require(history()==before,"Container PostgreSQL alterado")
    inspect_live(r)
    check_schema(r.get("nbi_audit"),r.get("catalog"))
    print(f"Troca e verificação em {time.monotonic()-start:.1f}s",flush=True)

def publish(r,previous):
    write(app/compose_name,r["compose"],0o644)
    if script != app/"install.sh": write(app/"install.sh",script.read_text(),0o755)
    hook=source/"deploy/certbot/50-genieanalytics-reload"
    if not lab and hook.is_file() and r["settings"]["ANALYTICS_SSL_HOST_ROOT"]=="/etc/letsencrypt":
        write(root/"etc/letsencrypt/renewal-hooks/deploy"/hook.name,hook.read_text(),0o755)
    write(active,dict(current=r,previous=previous))
    (state/"switch.yml").unlink(missing_ok=True)
    pending.unlink(missing_ok=True)

def restore(old):
    r=old["current"]
    require(r["schema"]==1 and history()[1]==r["volume"],"Rollback incompatível")
    check_schema()
    activate(r)
    publish(r,old.get("previous"))
    print("Restaurada",r["version"])

def describe(r):
    print("Versão",r["version"],r["commit"],"volume",r["volume"])
    for s in services: print(s,r["images"][s],r["ids"][s][:19])

def fresh_env():
    # Usado somente na primeira instalação. Uma URI de leitura já provisionada tem prioridade.
    acs=envfile(root/"opt/genieacs/genieacs.env")
    gateway=docker("network","inspect","bridge","--format","{{(index .IPAM.Config 0).Gateway}}")
    cert=Path(acs.get("GENIEACS_UI_SSL_CERT",""))
    key=Path(acs.get("GENIEACS_UI_SSL_KEY",""))
    require(cert.is_file() and key.is_file() and cert.parent==key.parent,"Configure o par TLS do GenieACS")
    dbpass=secrets.token_hex(24)
    mongo=acs.get("ANALYTICS_MONGODB_URI")
    uri=urlsplit(mongo or acs.get("GENIEACS_MONGODB_CONNECTION_URL",""))
    database=unquote(uri.path.strip("/"))
    require(uri.scheme in ("mongodb","mongodb+srv") and uri.hostname and re.fullmatch(r"[\w-]+",database),
            "Conexão MongoDB do GenieACS inválida")
    if not mongo:
        password=secrets.token_hex(32)
        host=uri.netloc.rsplit("@",1)[-1]
        query=[(k,v) for k,v in parse_qsl(uri.query) if k.lower()!="authsource"]+[("authSource","admin")]
        mongo=urlunsplit((uri.scheme,"analytics_ro:"+password+"@"+host,uri.path,urlencode(query),""))
        # A URI administrativa não é passada na linha de comando nem gravada em disco.
        docker("run","--rm","--network","host","-e","GENIEACS_MONGO_URI","-e","RO_PASSWORD","-e","DB",
            "mongo:7@sha256:3210401160ca092340cc794e2c26a428032b9b7b17cefc96a7e347d894bb1e02",
            "mongosh","--quiet","--nodb","--eval",
            """const a=new Mongo(process.env.GENIEACS_MONGO_URI).getDB("admin");
               const res=a.runCommand({createUser:"analytics_ro",pwd:process.env.RO_PASSWORD,
                   roles:[{role:"read",db:process.env.DB}]}); if (res.ok!==1) quit(1);""",
            env=dict(GENIEACS_MONGO_URI=acs["GENIEACS_MONGODB_CONNECTION_URL"],RO_PASSWORD=password,DB=database))
    values=dict(POSTGRES_DB="genieanalytics_history",POSTGRES_USER="analytics_history",POSTGRES_PASSWORD=dbpass,
        ANALYTICS_HISTORY_URL=f"postgres://analytics_history:{dbpass}@127.0.0.1:5434/genieanalytics_history",
        MONGODB_URI=mongo,MONGODB_DATABASE=database,ANALYTICS_CONFIG_KEY=secrets.token_hex(32),
        ANALYTICS_INITIAL_ADMIN_PASSWORD=secrets.token_hex(24),ANALYTICS_HTTPS_PORT="8030",
        GENIEACS_NBI_URL="http://127.0.0.1:"+acs.get("GENIEACS_NBI_PORT",acs.get("NBI_PORT","7557")),
        ANALYTICS_SSL_DIR=str(cert.parent),ANALYTICS_SERVER_NAME=cert.parent.name,
        ANALYTICS_SSL_HOST_ROOT="/etc/letsencrypt" if cert.is_relative_to("/etc/letsencrypt") else str(cert.parent),
        ANALYTICS_SSL_CERT_FILE=cert.name,ANALYTICS_SSL_KEY_FILE=key.name,ANALYTICS_TLS_ENABLED="true",
        ANALYTICS_API_PORT="3085",ANALYTICS_API_BIND_HOST=gateway,ANALYTICS_UPSTREAM_HOST=gateway,
        HISTORY_VOLUME_NAME=default_volume)
    require(all(not re.search(r"[\r\n']",v) for v in values.values()),"Valor de ambiente inválido")
    write(conf,"".join(f"{k}='{v}'\n" for k,v in values.items()))
    print("Credenciais iniciais disponíveis somente em",conf)

def main():
    run("docker","compose","version")
    # Bloqueio por diretório, inclusive na primeira adoção da instalação legada.
    lock=os.open(root if lab else Path("/run"),os.O_RDONLY)
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    if action=="status" and not active.exists() and not (app/compose_name).exists() and not pending.exists() and not (state/"installing.json").exists():
        print("GenieAnalytics não instalado")
        return
    if action=="status" or (action=="check" and source==app):
        require(not pending.exists(),"Transição interrompida. Use rollback.")
        require(not (state/"installing.json").exists(),"Instalação interrompida. Retome o pacote original.")
        r=read(active)["current"] if active.exists() else legacy()
        describe(r)
        if active.exists() and read(active)["previous"]: print("Anterior",read(active)["previous"]["version"])
        inspect_live(r)
        if action=="check":
            require((app/compose_name).read_text()==r["compose"],"Compose local divergente")
            validate_config(r)
            check_schema(r.get("nbi_audit"),r.get("catalog"))
        return
    if action=="rollback":
        if pending.exists():
            restore(read(pending))
            return
        require(active.exists(),"Sem versão anterior registrada")
        state_now=read(active)
        old=state_now["previous"]
        if not old:
            inspect_live(state_now["current"])
            print("Nenhum rollback pendente")
            return
        require(old["schema"]==state_now["current"]["schema"],"Rollback de esquema não autorizado")
        require(digest(conf)==old["env_hash"] and history()[1]==old["volume"],"Configuração ou volume divergentes")
        check_schema()
        for svc in services:
            require(docker("image","inspect",old["images"][svc],"--format","{{.Id}}")==old["ids"][svc],
                    "Imagem anterior ausente ou divergente: "+svc)
        write(pending,dict(current=old,previous=None))
        restore(read(pending))
        return
    require(not pending.exists(),"Transição pendente. Execute rollback antes de prosseguir.")
    r=package()
    new_install=state/"installing.json"
    fresh=not active.exists() and (new_install.exists() or not any(container(s,False) for s in (*services,"history-db")))
    if fresh:
        require(not lab or conf.is_file(),"O teste exige configuração sintética")
        require(action!="update","Instalação não encontrada. Update não cria banco.")
        require(not (app/compose_name).exists() or new_install.exists(),"Instalação parcial encontrada. Confira a implantação.")
        volume=envfile(conf).get("HISTORY_VOLUME_NAME",default_volume) if conf.exists() else default_volume
        volumes=docker("volume","ls","-q").split()
        if new_install.exists():
            require(read(new_install)==dict(commit=r["commit"],volume=volume),"Retome com o mesmo pacote e volume")
        else:
            require(not {volume,default_volume,project+"-history"}.intersection(volumes),
                    "Volume preexistente sem instalação reconhecida. Operação bloqueada.")
        if action=="check":
            require(conf.is_file() or (root/"opt/genieacs/genieacs.env").is_file(),"Configuração de origem ausente")
            print("Primeira instalação. Nenhuma alteração realizada.")
            return
        r["images"]=image_tags(r)
        load_images(r)
        write(new_install,dict(commit=r["commit"],volume=volume))
        if not conf.exists(): fresh_env()
        r.update(settings=settings(),volume=volume,env_hash=digest(conf))
        validate_config(r)
        if volume not in volumes:
            options=["--opt","type=tmpfs","--opt","device=tmpfs","--opt","o=size=512m"] if lab else []
            docker("volume","create",*options,volume)
        compose(r,"up","-d","--no-build","--wait","--wait-timeout","90","history-db",stream=True,timeout=300)
        activate(r)
        publish(r,None)
        new_install.unlink()
    else:
        old=read(active) if active.exists() else dict(current=legacy(),previous=None)
        current=old["current"]
        describe(current)
        require((app/compose_name).read_text()==current["compose"],"Compose instalado divergente")
        require(current["schema"]==r["schema"],"Mudança de esquema exige autorização específica")
        inspect_live(current)
        db,volume=check_schema(current.get("nbi_audit"),current.get("catalog"))
        if r["commit"]==current["commit"]:
            require(r["manifest"]==current["manifest"],"Mesmo commit com conteúdo divergente")
            print("Versão já instalada")
            return
        require(action!="install","Instalação encontrada. Use update para trocar a versão.")
        require(version_key(r["version"])>version_key(current["version"]),"Versão candidata deve ser superior")
        r.update(settings=current["settings"],volume=volume,env_hash=current["env_hash"],images=image_tags(r))
        candidate=validate_config(r)
        running=dict(pair.split("=",1) for pair in container("analytics")["Config"]["Env"])
        for key in ("MONGODB_URI","MONGODB_DATABASE","MONGODB_URI_2","MONGODB_DATABASE_2","ANALYTICS_HISTORY_URL",
                    "ANALYTICS_CONFIG_KEY","GENIEACS_NBI_URL","HOST","PORT"):
            require(candidate.get(key,"")==running.get(key,""),"Configuração divergente: "+key)
        if action=="check":
            print("Atualização compatível. Nenhuma alteração realizada.")
            return
        load_images(r)
        require(check_schema()==(db,volume) and digest(conf)==current["env_hash"],"Instalação alterada durante a importação")
        inspect_live(current)
        preserve(current)
        write(pending,old)
        try:
            activate(r)
            publish(r,current)
        except (Exception,KeyboardInterrupt):
            print("Falha na troca. Restaurando imagens e configuração anteriores.",file=sys.stderr)
            restore(old)
            raise
    print("Ativa",r["version"],r["commit"])

try:
    main()
except (RuntimeError,OSError,ValueError,KeyError,subprocess.TimeoutExpired) as exc:
    print("Erro:",exc,file=sys.stderr)
    sys.exit(1)
PY
