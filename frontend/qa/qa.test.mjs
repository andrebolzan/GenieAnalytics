import test from 'node:test'
import assert from 'node:assert/strict'
import { seed } from './seed.mjs'
import { createApi } from './api.mjs'

const db = seed()
const api = createApi(db)
const get = path => {
  const [status,data] = api('/analytics/api/'+path)
  assert.equal(status,200,path)
  return data
}

test('seed estável, identidades únicas e quatro estados',()=>{
  assert.ok(JSON.stringify(db)===JSON.stringify(seed()))
  const rows = db.devices.map(d=>d.cpe)
  for(const key of ['serial','mac','wanIp']) assert.equal(new Set(rows.map(r=>r[key])).size,100)
  assert.deepEqual(Object.values(Object.groupBy(rows,r=>r.status)).map(g=>g.length),[70,15,10,5])
  assert.equal(get('overview').inventory.devices,100)
  assert.equal(get('distribution').models.length,10)
  assert.equal(get('cpes/lifecycle-summary').online,70)
})

test('telemetria, eventos e clientes até o último Inform',()=>{
  for(const {cpe,clients,events,changes} of db.devices){
    const {cpuHistory} = get('cpes/'+cpe.id)
    assert.equal(cpuHistory.length,721)
    assert.equal(cpuHistory.at(-1).timestamp,cpe.lastInform)
    assert.equal(cpuHistory.at(-1).value,cpe.cpu.value)
    for(const h of [24,168,720]) assert.equal(Date.parse(cpe.lastInform)-Date.parse(cpuHistory.at(-1-h).timestamp),3600000*h)
    assert.ok(cpuHistory.every(s=>s.value>=0 && s.value<=100 && s.ram>=0 && s.ram<=100 && (s.temperature===null || s.temperature>0 && s.temperature<100)))
    assert.ok(events.every(e=>Date.parse(e.occurredAt)<=Date.parse(db.generatedAt)))
    assert.ok(changes.every(c=>cpe.fields[c.fieldPath]===c.newValue))
    assert.ok(clients.every(c=>c.vendor && c.lastSeen===cpe.lastInform && (c.rssi===null || c.wifi && c.rssi<0)))
  }
  assert.equal(get('cpes/QA0002').cpuHistory[0].temperature,null)
  assert.equal(get('cpes/QA0010/wifi-analysis').survey.length,0)
  assert.ok(get('cpes/QA0001/wifi-analysis').survey.some(s=>s.frequencyMHz>5000))
})

test('paginação, busca, grupos e guias',()=>{
  assert.equal(get('inventory/devices?page=4&limit=25').items[0].id,'QA0076')
  assert.equal(get('inventory/devices?search=arquivada').total,5)
  for(const {name,models} of get('inventory/device-facets').manufacturers){
    for(const model of models) assert.equal(get('inventory/devices?'+new URLSearchParams({manufacturer:name,model:model.name})).total,model.count)
  }
  assert.equal(get('inventory/devices?manufacturer=RMA').total,13)
  for(const tab of ['timeline','clients','neighbors','wifi','logins','reboots']) assert.ok(get('cpes/QA0001/'+tab).items.length)
  assert.equal(typeof get('cpes/QA0001/diagnostic').login,'string')
})

test('ACL simulada do mapa e bloqueio de escrita',()=>{
  assert.equal(get('cpes/map/points').points.length,100)
  const restricted = createApi(db,false)
  assert.equal(restricted('/analytics/api/auth/session')[1].mapCanRead,false)
  assert.equal(restricted('/analytics/api/cpes/map/points')[0],403)
  assert.equal(api('/analytics/api/cpes/QA0001/location','POST')[0],403)
  assert.equal(api('/analytics/api/cpes/QA0101')[0],404)
})

test('nota Wi-Fi da ficha distingue medição completa, parcial e sem rádio', () => {
  const complete = get('cpes/QA0001').cpe.wifiScore
  assert.equal(complete.total, Math.round((6 * complete.signal + 4 * complete.channel) / 10))
  assert.equal(complete.coverage.surveyed, 2)
  const partial = get('cpes/QA0002').cpe.wifiScore
  assert.equal(partial.total, null)
  assert.equal(partial.signal, null)
  assert.ok(Number.isFinite(partial.channel))
  assert.equal(get('cpes/QA0010').cpe.wifiScore.status, 'unavailable')
})

test('linha do tempo usa sete dias, categorias da API e não duplica canal', () => {
  const categories = new Set()
  for (const { cpe } of db.devices) {
    const { items, periodDays } = get('cpes/' + cpe.id + '/timeline')
    assert.equal(periodDays, 7)
    let previous = Date.parse(db.generatedAt)
    for (const event of items) {
      const time = Date.parse(event.occurredAt)
      assert.ok(time <= previous && time >= Date.parse(db.generatedAt) - 7 * 86400000)
      assert.ok(!event.details?.fieldPath?.endsWith('.Channel'))
      previous = time
      categories.add(event.category)
    }
  }
  assert.deepEqual(categories, new Set(['lifecycle', 'configuration', 'wifi', 'telemetry']))
  assert.equal(get('cpes/QA0099/timeline').items.length, 0)
})
