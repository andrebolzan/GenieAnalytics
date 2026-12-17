import test from 'node:test'
import assert from 'node:assert/strict'
import { cpeHash, parseAnalyticsHash, readCpeContext } from '../src/cpeRoute.ts'
import { seed } from './seed.mjs'
import { createApi } from './api.mjs'

const api = createApi(seed())
function get(path) {
  const [status, body] = api('/analytics/api/' + path)
  assert.equal(status, 200)
  return body
}

test('Fabricante, modelo, ficha, timeline e mapa preservam o contexto ao voltar', () => {
  const { manufacturers } = get('inventory/device-facets')
  for (const { name, count, models } of manufacturers) {
    const list = cpeHash('', '', name, '')
    assert.equal(get('inventory/devices?' + list.split('?')[1]).total, count)
    for (const model of models) {
      const filtered = cpeHash('', '', name, model.name)
      const { items, total } = get('inventory/devices?' + filtered.split('?')[1])
      assert.equal(total, model.count)
      const { id } = items[0]
      const detail = cpeHash(id, 'overview', name, model.name)
      const timeline = cpeHash(id, 'timeline', name, model.name)
      const map = cpeHash('', '', name, model.name, id)
      assert.ok(get('cpes/map/points').points.some(p => p.id === readCpeContext(map).focus))
      assert.equal(parseAnalyticsHash(map).page, 'map')
      const events = get('cpes/' + id + '/timeline')
      assert.equal(events.periodDays, 7)
      assert.equal(events.items.length > 0, items[0].status !== 'arquivada', id)
      for (const hash of [map, timeline, detail, filtered, list]) {
        const { page, cpeId, cpeTab } = parseAnalyticsHash(hash)
        const { manufacturer, model: selected, focus } = readCpeContext(hash)
        assert.equal(manufacturer, name)
        assert.equal(selected, hash === list ? '' : model.name)
        assert.equal(cpeHash(cpeId, cpeTab, manufacturer, selected, page === 'map' ? focus : undefined), hash)
      }
    }
  }
})

test('Links antigos e caracteres reservados', () => {
  assert.equal(cpeHash('', '', '', ''), '#/cpes')
  assert.equal(parseAnalyticsHash('#/cpe/QA0001/timeline').cpeTab, 'timeline')
  const hash = cpeHash('A/B?', 'timeline', 'A+B & C', 'X/Y')
  assert.equal(parseAnalyticsHash(hash).cpeId, 'A/B?')
  assert.deepEqual(readCpeContext(hash), { manufacturer: 'A+B & C', model: 'X/Y', focus: '' })
})

test('Busca e paginação com fabricante selecionado nas rotas da ficha', () => {
  const list = cpeHash('', '', 'Aurora', '')
  const query = list.split('?')[1]
  const first = get('inventory/devices?' + query + '&limit=1&page=1')
  const second = get('inventory/devices?' + query + '&limit=1&page=2')
  assert.equal(first.pages, first.total)
  assert.notEqual(first.items[0].id, second.items[0].id)
  const { id, manufacturer, model } = second.items[0]
  assert.equal(manufacturer, 'Aurora')
  const result = get('inventory/devices?' + query + '&search=' + encodeURIComponent(id))
  assert.deepEqual(result.items.map(item => item.id), [id])
  for (const tab of ['overview', 'wifi-analysis', 'clients', 'diagnostic', 'history', 'reboots', 'configuration', 'timeline']) {
    const hash = cpeHash(id, tab, manufacturer, model)
    assert.equal(parseAnalyticsHash(hash).cpeTab, tab)
    assert.deepEqual(readCpeContext(hash), { manufacturer, model, focus: '' })
  }
})
