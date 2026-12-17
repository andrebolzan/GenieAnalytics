import test from 'node:test'
import assert from 'node:assert/strict'
import { stabilityIndex } from '../src/stabilityIndex.ts'
import { createApi } from './api.mjs'
import { seed } from './seed.mjs'

test('Home QA calcula por CPE, filtra fabricante e volta ao parque', () => {
  const data = seed()
  const samples = [
    ['A', ' Alfa ', 86401], ['B', 'Alfa', 86400], ['C', 'Alfa', null],
    ['D', 'Beta', 0], ['E', null, 90000], ['F', '', undefined],
    ['A', ' Alfa ', 86401], [' ', 'Beta', 90000]
  ]
  data.devices = data.devices.slice(0, samples.length)
  samples.forEach(([serial, manufacturer, uptime], i) => {
    Object.assign(data.devices[i].cpe, { serial, manufacturer, uptime })
  })
  const [status, summary] = createApi(data)('/analytics/api/cpes/stability-summary')
  assert.equal(status, 200)
  const view = name => stabilityIndex(summary.stabilityByManufacturer, name)
  assert.deepEqual(view(), {
    options: ['Alfa', 'Beta', 'Não informado'], manufacturer: '',
    total: 6, stable: 2, tracked: 4, percent: 200 / 6
  })
  assert.equal(view('Alfa').percent, 100 / 3)
  assert.equal(view('Beta').percent, 0)
  assert.equal(view('Não informado').percent, 50)
  assert.deepEqual(view(''), view())
  assert.deepEqual(view('removido'), view())
})

test('ausência de resumo, inventário vazio e falta de amostras não indicam 0%', () => {
  assert.equal(stabilityIndex().percent, null)
  assert.equal(stabilityIndex([]).percent, null)
  const groups = [{ manufacturer: 'A', total: 3, tracked: 0, stable: 0 }]
  assert.equal(stabilityIndex(groups, 'A').percent, null)
})
