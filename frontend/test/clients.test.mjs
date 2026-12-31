import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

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
      const extra = url.endsWith('/CpeWorkspace.tsx') ? '\nexport { ClientsView, NeighborView, sortedNeighbors, relativeTime, TimelineView }' : ''
      const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8') + extra, {
        fileName: url, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
      })
      return { format: 'module', source: outputText, shortCircuit: true }
    }
  })
  return import('../src/CpeWorkspace.tsx').finally(() => hooks.deregister())
}

test('Clientes renderiza 128 hosts com nome e fallback', async t => {
  const { ClientsView } = await loadView()
  const items = Array.from({ length: 128 }, (_, i) => {
    const mac = (i % 2 ? '02' : '00') + 'abcdef00' + i.toString(16).padStart(2, '0')
    return { mac, wifi: Boolean(i % 2), rssi: -55, hostname: i ? 'Host ' + i : null,
      firstSeen: '2026-12-17T10:00:00Z', lastSeen: '2026-12-17T11:00:00Z' }
  })
  const render = () => renderToStaticMarkup(createElement(ClientsView, { data: { items }, loading: false }))
  const html = render()
  assert.equal(html.split('role="listitem"').length - 1, 128)
  for (const label of ['Hostname não reportado', 'Host 127']) assert.ok(html.includes(label))
  const samples = Array.from({ length: 11 }, () => {
    const start = performance.now()
    render()
    return performance.now() - start
  }).sort((a, b) => a - b)
  t.diagnostic('SSR aquecido em ms, mediana ' + samples[5].toFixed(2) + ', máximo ' + samples[10].toFixed(2))
})

test('Clientes mostra estado vazio e um cliente sem nome', async () => {
  const { ClientsView } = await loadView()
  const render = items => renderToStaticMarkup(createElement(ClientsView, { data: { items }, loading: false }))
  assert.match(render([]), /A CPE ainda não reportou dispositivos LAN ou Wi-Fi/)
  const html = render([{ mac: '00abcdef1234' }])
  assert.match(html, /Hostname não reportado/)
  assert.equal(html.split('role="listitem"').length - 1, 1)
})

test('Rede local mostra sinal recente somente nos clientes Wi-Fi', async () => {
  const { ClientsView } = await loadView()
  const render = overrides => renderToStaticMarkup(createElement(ClientsView, {
    data: { items: [{ mac: 'AA', wifi: true, rssi: -66, ...overrides }] },
  }))
  assert.doesNotMatch(render({ wifi: false }), /-66 dBm/)
  assert.doesNotMatch(render({ recentlyObserved: false }), /-66 dBm/)
  assert.doesNotMatch(render({ active: false }), /-66 dBm/)
  assert.match(render({}), /-66 dBm/)
  assert.match(render({hostname:'Android-TV'}), /lucide-tv/)
  assert.match(render({rssi:-65}), /rssi-ruler.*left:50%/)
  for (const sample of [{active:false},{historical:true},{signalRecent:false},{rssi:null},{wifi:false}])
    assert.doesNotMatch(render(sample), /rssi-ruler/)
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

test('rede local exibe metadados, ícones por tipo e separa histórico de leitura atual',async()=>{
  const { ClientsView }=await loadView()
  const items=['iPhone','Smart-TV','Desktop','Notebook','Galaxy','Router','outro'].map((hostname,i)=>({
    mac:'02:00:00:00:00:0'+i,hostname,active:i<3,historical:i===4,recentlyObserved:i<4,
    interfaceType:i===0?'Ethernet':'Wi-Fi',wifi:i!==0,rssi:i>=3?-80:-55,vendor:'Exemplo',
    ip:'192.0.2.1',ipv6:'2001:db8::1',addressSource:'DHCP',leaseRemaining:600,ssid:'Sala'
  }))
  const html=renderToStaticMarkup(createElement(ClientsView,{data:{items,lan:{dhcp:true,gateway:'192.0.2.254'}}}))
  for (const text of ['iPhone','lucide-tv','lucide-monitor','lucide-laptop','lucide-smartphone','lucide-router','lucide-circle-help',
    'lucide-cable','lucide-wifi','Ativo','Inativo','Somente histórico','Sem data de origem','SSID Sala','2001:db8::1',
    '02:00:00:00:00:00','192.0.2.254','Servidor DHCP','Exemplo']) assert.ok(html.includes(text),text)
  assert.doesNotMatch(html,/-80 dBm/)
})
