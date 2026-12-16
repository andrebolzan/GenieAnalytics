import test from 'node:test'
import assert from 'node:assert/strict'
import { readSkin, selectSkin, skinRegistry } from './skins.ts'
import { qaFleet, summarize } from './fleet.ts'

test('troca a ordem e restaura a preferência', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  const store = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => store.get(key), setItem: (key, value) => store.set(key, value),
  } })
  assert.equal(readSkin(), 'standard')
  for (const skin of ['noc', 'standard']) {
    assert.equal(selectSkin(skin), skin)
    assert.equal(readSkin(), skin)
  }
  assert.deepEqual(skinRegistry.noc.order, ['telemetry', 'inventory'])
  assert.deepEqual(skinRegistry.standard.order, ['inventory', 'telemetry'])
  store.set([...store.keys()][0], '__proto__')
  assert.equal(readSkin(), 'standard')
  Object.defineProperty(globalThis, 'localStorage', { get() { throw Error('bloqueado') } })
  assert.equal(selectSkin('noc'), 'noc')
  assert.equal(readSkin(), 'standard')
})

test('preserva os totais da API sintética e o recorte por estado e tag', () => {
  const items = Array.from({length: 100}, (_, i) => ({
    serial: 'QA' + String(i + 1).padStart(4, '0'), manufacturer: 'Teste', model: 'M1',
    tags: i < 10 ? ['RMA'] : [], status: i % 2 ? 'online' : 'offline',
  }))
  const rows = qaFleet({ items, total: 100 })
  const { scope, selected, groups } = summarize(rows, 'Teste', 'RMA', 'online')
  assert.equal(scope.length, 10)
  assert.equal(selected.length, 5)
  assert.equal(groups[0].count, 5)
  assert.equal(rows.length, 100)
})

test('renderiza os mesmos dados da frota nas duas hierarquias', async t => {
  try {
    import.meta.resolve('vite')
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    return t.skip('Dependências do frontend ausentes')
  }
  const { createServer } = await import('vite')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const vite = await createServer({
    root: new URL('../', import.meta.url).pathname,
    configFile: false, envFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { DashboardLayout, SkinPicker } = await vite.ssrLoadModule('/src/SkinLayout.tsx')
  const { default: FleetOverview } = await vite.ssrLoadModule('/src/FleetOverview.tsx')
  const rows = [
    { serial: 'QA0001', manufacturer: 'Teste', model: 'M1', status: 'online', tags: ['RMA'] },
    { serial: 'QA0002', manufacturer: 'Teste', model: 'M2', status: 'offline', tags: [] },
  ]
  for (const skin of ['standard', 'noc']) {
    const picker = renderToStaticMarkup(createElement(SkinPicker, { skin, change() {} }))
    assert.match(picker, new RegExp('value="' + skin + '" selected'))
    const html = renderToStaticMarkup(createElement(DashboardLayout, {
      skin, inventory: createElement(FleetOverview, { rows, open() {} }),
      telemetry: createElement('h2', null, 'Estabilidade'),
    }))
    assert.match(html, /Teste · 2 CPEs/)
    assert.match(html, /M1<meter/)
    assert.match(html, /M2<meter/)
    assert.match(html, /RMA · 1/)
    assert.match(html, /Estabilidade/)
    assert.equal(html.indexOf('Estabilidade') < html.indexOf('Parque de CPEs'), skin === 'noc')
  }
})
