#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
test -f docker-compose.yml
for action in start stop build; do
    script="scripts/automation/$action-dev.sh"
    bash -n "$script"
    case "$action" in
        start) args='up -d' ;;
        stop) args='down' ;;
        build) args='build' ;;
    esac
    [[ $(grep docker "$script") == "docker compose -f docker-compose.yml $args" ]]
done

node <<'JS'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const commands = require('./handoff/project.json').automation
const docs = fs.readFileSync('handoff/07_AMBIENTE_E_DEPENDENCIAS.md', 'utf8')
for (const key of ['install', 'build', 'test', 'healthcheck']) {
  assert(commands[key] && docs.includes(commands[key]))
  for (const cmd of commands[key].split(' && ')) {
    const match = /^npm --prefix (backend|frontend) (ci|run (\S+))$/.exec(cmd)
    if (match) {
      const pkg = require('./' + match[1] + '/package.json')
      if (match[3]) assert(pkg.scripts[match[3]])
      else assert(fs.existsSync(match[1] + '/package-lock.json'))
    } else {
      assert(/^(node --check|bash) \S+$/.test(cmd))
      assert(fs.statSync(cmd.split(' ').pop()).isFile())
    }
  }
}
JS
command -v npm curl >/dev/null
node --check backend/src/server.mjs
bash -n scripts/automation/healthcheck.sh
bash -n scripts/automation/package-release.sh

tmp=$(mktemp -d "$PWD/.ops-test.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/app/scripts/automation" "$tmp/app/backend"/{dist,build,node_modules}
cp scripts/automation/package-release.sh "$tmp/app/scripts/automation/"
cd "$tmp/app"
echo '{"version":"1.2.3"}' > backend/package.json
touch .env backend/{.env.local,cert.pem,token.key,dist/a,build/b,node_modules/c}
bash scripts/automation/package-release.sh
file=genieacs-analytics-v1.2.3.tar.gz
(cd .. && sha256sum -c "$file.sha256")
tar -tzf "../$file" | sort > ../actual
printf '%s\n' ./ ./backend/ ./backend/package.json ./scripts/ ./scripts/automation/ ./scripts/automation/package-release.sh | sort > ../expected
diff -u ../expected ../actual
rm "../$file" "../$file.sha256"

# Simula uma falha de exclusão na criação do tar.
tar() {
    if [[ $1 == -czf ]]; then
        command tar -czf "$2" ./backend/package.json ./.env
    else
        command tar "$@"
    fi
}
export -f tar
if bash scripts/automation/package-release.sh 2>../error; then exit 1; fi
grep -q 'Conteúdo do pacote inválido' ../error
[[ ! -e ../$file && ! -e ../$file.sha256 ]]
echo 'Testes DEV de automação passaram.'
