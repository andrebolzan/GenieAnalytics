import test from "node:test"
import assert from "node:assert/strict"
process.env.ANALYTICS_TRAFFIC_IP_PROFILES = JSON.stringify([{ manufacturer: "Teste", model: "A", wan: 3 }])
const { trafficSamples, trafficRates, trafficProjection } = await import("../src/traffic.mjs")

const metric = (_value, _timestamp = 10000) => ({ _value, _timestamp })
const read = doc => trafficSamples(doc, 10000, 5000)
const port = upstream => ({ Upstream: metric(upstream), Stats: { BytesReceived: metric(100), BytesSent: metric(20) } })

test("prioridade por modelo, sem somar IP, WAN comum e Ethernet", () => {
  assert.equal(trafficProjection["Device.IP.Interface.3.Stats.BytesReceived._timestamp"], 1)
  const doc = {
    _deviceId: { _Manufacturer: "Teste", _ProductClass: "A" },
    Device: { IP: { Interface: { 3: port(true) } }, Ethernet: { Interface: { 1: port(true), 2: port(false) } } },
    InternetGatewayDevice: { WANDevice: { 1: { WANCommonInterfaceConfig: { TotalBytesReceived: metric(25) } } } }
  }
  assert.deepEqual(read(doc).map(r => [r.network, r.direction, r.bytes]), [
    ["WAN", "RX", "100"], ["WAN", "TX", "20"], ["LAN", "RX", "100"], ["LAN", "TX", "20"]
  ])
  assert.match(read(doc)[0].source, /IP\.Interface\.3/)
  doc._deviceId._ProductClass = "B"
  assert.deepEqual(read(doc).map(r => r.bytes), ["25", "100", "20"])
})

test("sem suporte, papel desconhecido, dados antigos ou imprecisos", () => {
  assert.deepEqual(read({}), [])
  const bad = { Upstream: metric(false), Stats: { BytesReceived: metric(1, 100), BytesSent: metric(2 ** 60) } }
  assert.deepEqual(read({ Device: { Ethernet: { Interface: { 1: port(undefined), 2: bad } } } }), [])
})

const row = (seconds, bytes, uptime = 100) => ({ sampled_at: new Date(seconds * 1000), bytes, uptime })
test("delta exato acima de 2^53, média em bits/s e zero real", () => {
  const result = trafficRates([row(5, "9007199254741001"), row(3, "9007199254741001"), row(1, "9007199254740993")])
  assert.deepEqual(result.map(r => [r.delta, r.bps]), [["0", 0], ["8", 32], [null, null]])
})

test("reset, overflow e reboot abrem nova base", () => {
  for (const before of ["100", "4294967295", "18446744073709551615"]) {
    const result = trafficRates([row(3, "4"), row(2, "1"), row(1, before)])
    assert.equal(result[1].reset, true)
    assert.equal(result[1].bps, null)
    assert.equal(result[0].bps, 24)
  }
  assert.equal(trafficRates([row(2, "300", 1), row(1, "10")])[0].bps, null)
})
