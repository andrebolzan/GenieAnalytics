#!/usr/bin/env bash
# QA efêmero. Apenas Docker local, TLS local, Mongo sintético e PostgreSQL em tmpfs.
set -euo pipefail
cd "$(dirname "$0")/.."
export DOCKER_HOST=unix:///var/run/docker.sock
unset DOCKER_CONTEXT
[[ $EUID != 0 ]]
umask 077
commit=$(git rev-parse --verify "${1:-HEAD}^{commit}")
GA_TEST_ROOT=/tmp/ga-test-$(openssl rand -hex 6)
mkdir "$GA_TEST_ROOT"
export GA_TEST_ROOT
root=$GA_TEST_ROOT
project=${root##*/}
volume=${project}_history_data
app=$root/opt/genieanalytics
config=$root/etc/genieanalytics/production.env
cleanup() {
    if (( $? )); then docker logs --tail 6 "$project-analytics-1" 2>&1 | cut -c1-350 || true; docker inspect "$project-analytics-1" --format "{{.HostConfig.NetworkMode}} {{json .State.Health}}" 2>/dev/null | cut -c1-500 || true; fi
    local id
    for id in $(docker ps -aq --filter "label=com.docker.compose.project=$project"); do
        docker rm -f "$id" >/dev/null
    done
    docker rm -f "$project-mongo" >/dev/null 2>&1 || true
    docker network rm "${project}_default" "${project}_web" >/dev/null 2>&1 || true
    if [[ $(docker volume inspect "$volume" -f '{{.Options.type}}' 2>/dev/null || true) == tmpfs ]]; then
        docker volume rm "$volume" >/dev/null
    fi
    for id in $(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep "^$project-" || true); do
        docker image rm "$id" >/dev/null || true
    done
    find -P "$root" -depth -delete
}
trap cleanup EXIT
mkdir -p "$root"/{candidate,certs,etc/genieanalytics,opt/genieanalytics}
if [[ -n ${3:-} ]]; then
    tar xzf "$3" --strip-components=1 -C "$root/candidate"
else
    bash deploy/package.sh "$commit" | tar xzf - --strip-components=1 -C "$root/candidate"
fi
[[ $(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["commit"])' "$root/candidate/release.json") == "$commit" ]]
[[ -s $root/candidate/analytics.tar && -s $root/candidate/frontend.tar ]]
python3 - "$root/candidate" <<'PY'
import hashlib,json,sys,tarfile
from pathlib import Path
root=Path(sys.argv[1])
r=json.loads((root/"release.json").read_text())
for service in ("analytics","frontend"):
    with tarfile.open(root/(service+".tar")) as image:
        desc,=json.load(image.extractfile("index.json"))["manifests"]
        raw=image.extractfile("blobs/sha256/"+desc["digest"][7:]).read()
        assert "sha256:"+hashlib.sha256(raw).hexdigest()==desc["digest"]==r["oci_ids"][service]
        assert json.loads(raw)["config"]["digest"]==r["ids"][service]
print("OK manifestos OCI individuais e IDs clássicos")
PY
if grep -q '^[[:space:]]*build:' "$root/candidate/docker-compose.production.yml"; then echo "Build em PRD proibido" >&2; exit 1; fi
cli=$root/candidate/install.sh
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=ga.test -addext subjectAltName=DNS:ga.test \
    -keyout "$root/certs/privkey.pem" -out "$root/certs/fullchain.pem" 2>/dev/null
cat >"$config" <<EOF
POSTGRES_DB=synthetic
POSTGRES_USER=synthetic
POSTGRES_PASSWORD=synthetic
ANALYTICS_HISTORY_URL=postgres://synthetic:synthetic@history-db:5432/synthetic
MONGODB_DATABASE=synthetic
MONGODB_URI=mongodb://mongo:27017/synthetic
ANALYTICS_CONFIG_KEY=synthetic
ANALYTICS_INITIAL_ADMIN_PASSWORD=Synthetic-only-123
ANALYTICS_HTTP_BIND_PORT=8031
ANALYTICS_HTTPS_PORT=$port
ANALYTICS_API_BIND_HOST=0.0.0.0
ANALYTICS_API_PORT=3085
ANALYTICS_UPSTREAM_HOST=analytics
ANALYTICS_TLS_ENABLED=true
ANALYTICS_SERVER_NAME=ga.test
ANALYTICS_SSL_HOST_ROOT=$root/certs
ANALYTICS_SSL_DIR=$root/certs
HISTORY_VOLUME_NAME=$volume
GENIEACS_NBI_URL=
EOF
cat >"$root/isolation.yml" <<EOF
services:
  history-db:
    ports: !reset []
    healthcheck: {interval: 1s}
  analytics:
    network_mode: !reset null
    networks: [default]
    environment:
      GENIEACS_NBI_URL: ""
    healthcheck:
      interval: 1s
      start_period: 1s
      retries: 3
  frontend:
    networks: [default, web]
    ports: !override ["127.0.0.1:$port:443"]
    healthcheck: {interval: 1s}
networks:
  default:
    name: ${project}_default
    external: true
  web: {}
EOF
docker network create --internal "${project}_default" >/dev/null
docker run --rm -d --network "${project}_default" --network-alias mongo --name "$project-mongo" \
    --tmpfs /data/db --tmpfs /data/configdb mongo:7 >/dev/null
expect_failure() {
    if "$@"; then echo "Falha esperada não ocorreu" >&2; exit 1; fi
}
sql() {
    docker exec -i "$project-history-db-1" psql -XAt -v ON_ERROR_STOP=1 -U synthetic -d synthetic "$@"
}
fingerprint() {
    docker inspect "$project-history-db-1" --format '{{.Id}} {{(index .Mounts 0).Name}}'
    sha256sum "$config"
    sql <<'SQL'
SELECT md5(string_agg(u::text,',' ORDER BY username)) FROM app_users u;
SELECT md5(string_agg(a::text,',' ORDER BY username)) FROM app_acl a;
SELECT md5(string_agg(m::text,',' ORDER BY migration_key)) FROM app_migrations m WHERE migration_key NOT IN ('nbi-operations-v1','equipment-catalog-v1');
SELECT value FROM cpe_cpu_samples WHERE device_id='fixture';
SQL
}
"$cli" --help
"$cli" check
expect_failure "$cli" update
echo extra > "$root/candidate/extra"
expect_failure "$cli" check
unlink "$root/candidate/extra"
size=$(stat -c %s "$root/candidate/frontend.tar")
printf x >> "$root/candidate/frontend.tar"
expect_failure "$cli" check
truncate -s "$size" "$root/candidate/frontend.tar"
echo 'OK imagem adulterada bloqueada'
if [[ ${2:-all} != upgrade ]]; then
    "$cli" install
    "$app/install.sh" status
    "$app/install.sh" check
    # A rota HTTPS deve alcançar a autenticação da API mesmo com a NBI desligada.
    [[ $(curl -sS --max-time 8 --noproxy '*' --cacert "$root/certs/fullchain.pem" \
        --resolve "ga.test:$port:127.0.0.1" -o /dev/null -w '%{http_code}' -X POST \
        "https://ga.test:$port/analytics/api/cpes/fixture/actions/reboot") == 401 ]]
    echo 'OK proxy HTTPS das ações'
    before=$(docker inspect "$project-analytics-1" --format '{{.Id}}')
    "$cli" install
    [[ $before == $(docker inspect "$project-analytics-1" --format '{{.Id}}') ]]
    echo 'OK instalação nova, TLS e reexecução'
    if [[ ${2:-all} == all ]]; then
        cleanup
        trap - EXIT
        bash "$0" "$commit" upgrade "${3:-}"
    fi
    exit
fi

# Anterior real do histórico (sem gravar uma segunda árvore de fontes).
for svc in backend frontend; do
    git archive --format=tar.gz 67a73a9 | docker buildx build --load -f "$svc/Dockerfile" -t "$project-$svc:legacy" -
done
git show 67a73a9:docker-compose.production.yml | sed -e "s/genieanalytics-backend:latest/$project-backend:legacy/" -e "s/genieanalytics-frontend:latest/$project-frontend:legacy/" > "$app/docker-compose.production.yml"
docker volume create --opt type=tmpfs --opt device=tmpfs --opt o=size=512m "$volume" >/dev/null
docker compose -p "$project" --env-file "$config" -f "$app/docker-compose.production.yml" -f "$root/isolation.yml" up -d --no-build --wait --wait-timeout 60
sql <<'SQL'
INSERT INTO app_users(username,salt,password_hash,role,active,must_change_password,device_profile,created_at)
VALUES ('synthetic','fixture','fixture','viewer',true,false,'redes',now());
INSERT INTO app_acl(username,resource,can_read,can_write,updated_at) VALUES ('synthetic','map',true,false,now());
INSERT INTO cpe_cpu_samples(device_id,value,parameter_path,collected_at) VALUES ('fixture',77,'synthetic',now());
SQL
before=$(fingerprint)
old_images=$(docker inspect -f '{{.Image}}' "$project-analytics-1" "$project-frontend-1")
"$cli" check
sql -c "INSERT INTO app_migrations(migration_key,details) VALUES ('unreviewed','{}')"
expect_failure "$cli" update
sql -c "DELETE FROM app_migrations WHERE migration_key='unreviewed'"
[[ $before == "$(fingerprint)" ]]
sql -c "CREATE TABLE equipment_changes(dummy TEXT)"
expect_failure "$cli" check
sql -c "DROP TABLE equipment_changes"
echo 'OK migração desconhecida e colisão de tabela bloqueadas'
sed -i '/^      retries: 3/a\      test: ["CMD-SHELL", "grep -q preview package.json"]' "$root/isolation.yml"
expect_failure "$cli" update
"$cli" status
[[ -f $root/var/lib/genieanalytics/active.json && ! -e $root/var/lib/genieanalytics/pending.json ]]
[[ $old_images == "$(docker inspect -f '{{.Image}}' "$project-analytics-1" "$project-frontend-1")" && $before == "$(fingerprint)" ]]
echo 'OK falha simulada e restauração automática'
sed -i '/grep -q preview/d' "$root/isolation.yml"
"$cli" update
"$app/install.sh" status
[[ $before == "$(fingerprint)" ]]
new_id=$(docker inspect -f '{{.Id}}' "$project-analytics-1")
"$cli" update
[[ $new_id == "$(docker inspect -f '{{.Id}}' "$project-analytics-1")" ]]
echo 'OK atualização, reexecução e preservação do banco, dados, ACL e credenciais'
[[ $(sql -c "SELECT count(*) FROM app_migrations WHERE migration_key='nbi-operations-v1'") == 1 ]]
[[ $(sql -c "SELECT count(*) FROM app_migrations WHERE migration_key='equipment-catalog-v1'") == 1 ]]
sql -c "INSERT INTO equipment_changes(kind,entry_id,author,value,affected) VALUES ('groups','synthetic','fixture','{}',0)"
sql -c "INSERT INTO nbi_operations(id,sn,device_id,command,username,role,profile,auth_source,target,status)
    VALUES ('fixture','synthetic','synthetic','reboot','fixture','admin','gerencia','analytics','reboot','unknown')"
"$app/install.sh" rollback
[[ $(sql -c "SELECT status FROM nbi_operations WHERE id='fixture'") == unknown ]]
[[ $(sql -c "SELECT author FROM equipment_changes WHERE entry_id='synthetic'") == fixture ]]
echo 'OK migração incremental e preservação da auditoria após rollback'
"$app/install.sh" status
[[ $old_images == "$(docker inspect -f '{{.Image}}' "$project-analytics-1" "$project-frontend-1")" && $before == "$(fingerprint)" ]]
echo 'OK rollback manual, mesmas imagens e dados'
