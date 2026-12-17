import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {seed} from '../../frontend/qa/seed.mjs'
import {documentFor} from './convert.mjs'

test('100 SN exclusivos e parâmetros TR-098 e TR-181 preservados', () => {
  const {devices} = seed()
  const docs = devices.map(documentFor)
  assert.equal(new Set(docs.map(d => d._deviceId._SerialNumber)).size, 100)
  for (const [i,doc] of docs.entries()) {
    const {cpe} = devices[i]
    assert.equal(doc._id,cpe.serial)
    assert.equal(doc._lastInform.toISOString(),cpe.lastInform)
    for (const [path,value] of Object.entries(cpe.fields)) {
      const leaf = path.split('.').reduce((obj,key)=>obj[key],doc)
      assert.equal(leaf._value,value)
      assert.equal(leaf._timestamp,doc._lastInform)
    }
  }
})

test('Compose exige variáveis QA e restringe publicação', () => {
  const yaml = readFileSync(new URL('../compose.qa.yml',import.meta.url),'utf8')
  const refs = yaml.match(/\$\{[^}]+\}/g)
  assert(refs.length > 10 && refs.every(ref => /^\$\{QA_[A-Z_]+:\?\}$/.test(ref)))
  assert.equal(yaml.match(/ports:/g).length,1)
  assert(yaml.includes('127.0.0.1:${QA_PORT:?}:80'))
  assert(yaml.includes('APP_MODE: development'))
  assert(yaml.includes('internal: true'))
})

const compose = readFileSync(new URL('../compose.qa.yml',import.meta.url),'utf8')

test('credenciais e política de cookie exigem referências integrais sem fallback', () => {
  const entries = [...compose.matchAll(/^      ([A-Z_]+): (.+)$/gm)]
    .filter(([,key]) => !['APP_MODE','TLS_ENABLED','MONGODB_DATABASE','POSTGRES_DB'].includes(key))
  assert.equal(entries.length, 14)
  for (const [,key,ref] of entries) {
    assert(/^\$\{QA_[A-Z_]+:\?\}$/.test(ref), key)
  }
})

test('URLs privadas geradas pelo init apontam para os bancos internos', () => {
  const script = readFileSync(new URL('../qa-runtime.sh',import.meta.url),'utf8')
  const routes = [...script.matchAll(/^    write_uri (\w+) (\w+) (\w+) (\w+) (\S+)$/gm)]
  assert.equal(routes.length, 2)
  for (const [,name,scheme,user,pass,target] of routes) {
    const mongo = scheme === 'mongodb'
    const key = mongo ? 'MONGODB_URI' : 'ANALYTICS_HISTORY_URL'
    assert(compose.includes(key + ': ${QA_' + name + ':?}'))
    assert(target === (mongo ? 'mongo/fleet_dev' : 'history-db/history_dev'))
    assert(compose.includes('${QA_' + user + ':?}') && compose.includes('${QA_' + pass + ':?}'))
  }
})

test('volumes de QA persistentes e limites de memória para cinco serviços', () => {
  assert(compose.includes('mongo_qa_data:/data/db'))
  assert(compose.includes('postgres_qa_data:/var/lib/postgresql/data'))
  const limits = [...compose.matchAll(/^    mem_limit: (\d+)m$/gm)]
  assert.equal(limits.length, 5)
  assert.equal(limits.reduce((sum, match) => sum + Number(match[1]), 0), 2898)
})

test('troca exige ensaio e porta livre e prevê retorno à porta de ensaio', () => {
  const script = readFileSync(new URL('../qa-runtime.sh',import.meta.url),'utf8')
  const branch = script.split('\n  switch)\n')[1].split(';;')[0]
  assert(branch.includes("verify\n    listeners=$(ss -H -ltn 'sport = :8031')"))
  assert(branch.includes('[[ -z $listeners ]] || exit 1\n    move_ui 8031 || { move_ui 18031; exit 1; }'))
  assert(!/\b(kill|pkill|fuser|systemctl)\b/.test(script))
})
