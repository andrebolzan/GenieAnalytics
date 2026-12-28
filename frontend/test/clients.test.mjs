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
      const extra = url.endsWith('/CpeWorkspace.tsx') ? '\nexport { ClientsView, TrafficView, NeighborView, sortedNeighbors, relativeTime, TimelineView }' : ''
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

test('Clientes e DHCP omite sinal, que permanece na guia Wi-Fi', async () => {
  const { ClientsView } = await loadView()
  const data = { items: [{ mac: 'AA', wifi: true, rssi: -66 }] }
  const render = wifiOnly => renderToStaticMarkup(createElement(ClientsView, { data, wifiOnly }))
  assert.doesNotMatch(render(false), /Sinal|dBm|Primeira observação/)
  assert.match(render(true), /-66 dBm/)
})

test('LAN combina RX e TX em MB sem misturar interfaces, excluir zero ou inventar deltas', async () => {
  const { TrafficView } = await loadView()
  const base = { network: 'LAN', sampled_at: '2026-12-17T10:00:00Z', source: 'eth1', direction: 'RX', delta: '1230000' }
  const data = { items: [base, { ...base, direction: 'TX', delta: '4560000' },
    { ...base, network: 'WAN', source: 'wan0' }, { ...base, source: 'eth2', delta: '0' },
    { ...base, source: 'eth3', delta: null, reset: true }] }
  const html = renderToStaticMarkup(createElement(TrafficView, { data }))
  assert.doesNotMatch(html, /WAN|wan0/)
  assert.match(html, /RX \(MB\).*TX \(MB\)/)
  assert.match(html, /eth1<\/td><td>1,23<\/td><td>4,56/)
  assert.match(html, /eth2<\/td><td>0,00<\/td><td>—/)
  assert.match(html, /Reinício do contador/)
})

test('Vizinhos mantém a última leitura por BSSID e ordena por nome, data e sinal', async () => {
  const { NeighborView, sortedNeighbors, relativeTime } = await loadView()
  const survey = [
    { ssid: 'Z', bssid: 'AA', rssi: -40, collectedAt: '2026-12-12' },
    { ssid: 'A', bssid: 'BB', rssi: -50, collectedAt: '2026-12-14' },
    { ssid: 'Z', bssid: 'aa', rssi: -80, collectedAt: '2026-12-15' },
    { ssid: null, bssid: 'CC', rssi: 0, collectedAt: '2026-12-13' }
  ]
  const order = (key, desc) => sortedNeighbors(survey, key, desc).map(item => item.bssid)
  assert.deepEqual(order('ssid', false), ['BB', 'aa', 'CC'])
  assert.deepEqual(order('collectedAt', true), ['aa', 'BB', 'CC'])
  assert.deepEqual(order('rssi', true), ['BB', 'aa', 'CC'])
  assert.deepEqual(order('rssi', false), ['aa', 'BB', 'CC'])
  assert.equal(relativeTime('2026-12-14', Date.parse('2026-12-17')), 'há 3 dias')
  const html = renderToStaticMarkup(createElement(NeighborView, { data: { survey } }))
  assert.match(html, /Rede oculta/)
  assert.match(html, /-80 dBm/)
  assert.doesNotMatch(html, /-40 dBm/)
})

test('Histórico mostra trocas de login e a linha do tempo mantém reboots', async () => {
  const { TimelineView } = await loadView()
  const items = [
    { eventType: 'reboot_detected', category: 'telemetry', details: { previousUptimeSeconds: 3600, uptimeSeconds: 60 } },
    { eventType: 'login_changed', category: 'lifecycle', details: { from: 'A', to: 'B' } },
    { eventType: 'parameter_changed', category: 'configuration', details: { fieldPath: 'WAN.DNS', oldValue: 'A', newValue: 'B' } },
    { eventType: 'wifi_channel_changed', category: 'wifi', details: { radioIndex: 1, channel: 6 } }
  ].map(row => ({ ...row, occurredAt: '2026-12-17T10:00:00Z' }))
  const render = history => renderToStaticMarkup(createElement(TimelineView, { history, data: { items, events: [items[1]] } }))
  assert.match(render(true), /Login alterado.*De A para B/)
  assert.doesNotMatch(render(true), /Reinicialização|WAN.DNS|canal 6/)
  assert.match(render(false), /Reinicialização detectada.*Login alterado.*WAN.DNS: A → B.*canal 6/)
})

test('Wi-Fi limita os intervalos ao período e mantém leituras antigas sem duração', async () => {
  await loadView()
  const { channelSpans, ChannelHistory, NeighborHistory } = await import('../src/WifiHistory.tsx')
  const at = h => new Date(Date.UTC(2026,11,20,h)).toISOString()
  const channels = [
    {radioIndex:1,channel:6,changedAt:at(1),lastSeen:at(5),isAuto:true},
    {radioIndex:2,channel:44,changedAt:at(2),lastSeen:at(6)},
    {radioIndex:1,channel:11,changedAt:at(7)}
  ]
  assert.deepEqual(channelSpans(channels,Date.parse(at(3)),Date.parse(at(8))).map(c=>c.ms),[7200000,10800000,0])
  const survey = [1,2].map(h=>({ssid:'Casa',bssid:'02:aa:bb:cc:dd:ee',channel:6,rssi:-40-h,collectedAt:at(h)}))
  const data = {channels,survey,generatedAt:at(9)}
  const html = renderToStaticMarkup(createElement(ChannelHistory,{data,band:'2g'}))
  assert.match(html,/4 h 0 min/)
  assert.match(html,/Sem duração/)
  assert.doesNotMatch(html,/canal 44/)
  const neighbors = renderToStaticMarkup(createElement(NeighborHistory,data))
  assert.match(neighbors,/1 BSSID.*2 leitura/)
  assert.match(neighbors,/-42 dBm.*-41 dBm/)
})
