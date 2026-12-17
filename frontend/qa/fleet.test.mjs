// node --experimental-strip-types --test qa/fleet.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { qaFleet, states, summarize } from '../src/fleet.ts'
import { seed } from './seed.mjs'
import { createApi } from './api.mjs'

const api = createApi(seed())
const [, page] = api('/analytics/api/inventory/devices?page=1&limit=100')
const rows = qaFleet(page)

test('Home exige a base QA inteira sem duplicação', () => {
  assert.equal(rows.length, 100)
  assert.equal(qaFleet({...page, items: rows.slice(1)}), null)
  assert.equal(qaFleet({...page, items: [rows[1], ...rows.slice(1)]}), null)
})

test('Estados, fabricantes e modelos reconciliam com o inventário', () => {
  const view = (status) => summarize(rows, '', '', status)
  assert.deepEqual(Object.keys(states).map(key => view(key).selected.length), [70,15,10,5])
  const { groups } = view('')
  assert.equal(groups.length, 5)
  const models = groups.flatMap(group => group.models)
  assert.equal(models.length, 10)
  assert.equal(models.reduce((sum, item) => sum + item.count, 0), 100)
})

test('RMA mantém o fabricante e aceita filtros cruzados', () => {
  const { selected, groups } = summarize(rows, '', 'RMA', '')
  assert.equal(selected.length, 13)
  for (const group of groups) {
    assert.equal(summarize(rows, group.name, 'RMA', '').scope.length, group.count)
  }
  assert.equal(summarize(rows, '', 'RMA', 'arquivada').selected.length, 5)
  assert.deepEqual(summarize(rows, '', 'online', 'offline').groups, [])
})
