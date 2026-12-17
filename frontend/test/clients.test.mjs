import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { lookupVendor } from '../../backend/src/oui.mjs'

// Transpila apenas os componentes locais, sem iniciar Vite ou montar a aplicação.
function loadView() {
  const hooks = registerHooks({
    resolve(id, ctx, next) {
      if (id === './SerialWarning') id += '.tsx'
      if (['./hooks/useCpeData', './serialSummary', './cpeRoute', './cpeDisplay'].includes(id)) id += '.ts'
      return next(id, ctx)
    },
    load(url, ctx, next) {
      if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }
      if (!url.endsWith('.tsx')) return next(url, ctx)
      const extra = url.endsWith('/CpeWorkspace.tsx') ? '\nexport { ClientsView }' : ''
      const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8') + extra, {
        fileName: url, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
      })
      return { format: 'module', source: outputText, shortCircuit: true }
    }
  })
  return import('../src/CpeWorkspace.tsx').finally(() => hooks.deregister())
}

test('Clientes renderiza 128 hosts com fabricante e fallback offline', async t => {
  const { ClientsView } = await loadView()
  const items = Array.from({ length: 128 }, (_, i) => {
    const mac = (i % 2 ? '02' : '00') + 'abcdef00' + i.toString(16).padStart(2, '0')
    return { mac, wifi: Boolean(i % 2), rssi: -55, vendor: i ? lookupVendor(mac) : 'Fabricante DEV',
      firstSeen: '2026-12-17T10:00:00Z', lastSeen: '2026-12-17T11:00:00Z' }
  })
  const render = () => renderToStaticMarkup(createElement(ClientsView, { data: { items }, loading: false }))
  const html = render()
  assert.equal(html.split('<tr>').length - 1, 129)
  for (const label of ['Fabricante DEV', 'Desconhecido', 'MAC local/privado']) assert.ok(html.includes(label))
  const samples = Array.from({ length: 11 }, () => {
    const start = performance.now()
    render()
    return performance.now() - start
  }).sort((a, b) => a - b)
  t.diagnostic('SSR aquecido em ms, mediana ' + samples[5].toFixed(2) + ', máximo ' + samples[10].toFixed(2))
})

test('Clientes mostra estado vazio e um cliente sem fabricante', async () => {
  const { ClientsView } = await loadView()
  const render = items => renderToStaticMarkup(createElement(ClientsView, { data: { items }, loading: false }))
  assert.match(render([]), /A CPE ainda não reportou clientes LAN ou Wi-Fi/)
  const html = render([{ mac: '00abcdef1234' }])
  assert.match(html, /00abcdef1234/)
  assert.match(html, /<td>Desconhecido<\/td>/)
  assert.equal(html.split('<tr>').length - 1, 2)
})
