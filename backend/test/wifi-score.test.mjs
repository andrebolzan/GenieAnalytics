import test from "node:test";
import assert from "node:assert/strict";
import { centerChannel, channelFrequency, calculateWifiScore, normalizeWifiClients, recommendWifiChannels } from "../src/wifi-score.mjs";

function score(signals, survey, channels = [1]) {
  return calculateWifiScore({
    wifiClients: signals.map(rssi => ({ rssi })),
    wifiChannels: channels.map(channel => ({ channel })),
    wifiSiteSurvey: survey.map((channel, i) => ({ channel, bssid: String(i) }))
  });
}

test("sinal, saturação e pesos", () => {
  assertFactors(score([-30, -50], [6]), { total: 100, signal: 100, channel: 100 });
  assertFactors(score([-70], [1]), { total: 62, signal: 50, channel: 80 });
  assertFactors(score([-85], Array(6).fill(1)), { total: 8, signal: 13, channel: 0 });
  assert.equal(score([-100], Array(5).fill(1)).total, 0);
});

test("ausência de dados preserva componentes independentes", () => {
  assertFactors(score([], [1]), { total: null, signal: null, channel: 80 });
  assertFactors(score([-50], []), { total: null, signal: 100, channel: null });
  assert.equal(score([-50], [36]).total, null);
  assert.equal(score([-50], [1], []).total, null);
  assert.equal(score([-101, 0, 80, NaN, null], [1]).total, null);
});

test("sobreposição em 2,4 GHz, isolamento em 5 GHz e média por canal distinto", () => {
  assert.equal(score([-50], [2]).channel, 84);
  assert.equal(score([-50], [40], [36]).channel, 100);
  assert.equal(score([-50], [1, 40], [1, 1, 36]).channel, 90);
});

test("ignora inativos, descarta sinal positivo e deduplica BSSID", () => {
  const path = "WiFi.Device.WiFi.AccessPoint.1.AssociatedDevice.";
  const wifiClients = normalizeWifiClients({
    [path+"1.MACAddress"]: "a", [path+"1.SignalStrength"]: 70,
    [path+"2.MACAddress"]: "b", [path+"2.X_RSSI"]: -90, [path+"2.Active"]: false,
    [path+"3.MACAddress"]: "c", [path+"3.X_RSSI"]: -110, [path+"3.SignalStrength"]: -50
  });
  assert.equal(wifiClients[0].rssi, null);
  assertFactors(calculateWifiScore({
    wifiClients, wifiChannels: [{ channel: 1 }],
    wifiSiteSurvey: ["aa", "AA"].map(bssid => ({ bssid, channel: 1 }))
  }), { total: 92, signal: 100, channel: 80 });
});

function assertFactors({ total, signal, channel }, expected) {
  assert.deepEqual({ total, signal, channel }, expected);
}

test("CT-01: observações ausentes, nulas e malformadas", () => {
  for (const input of [undefined, null, {}, { wifiClients: undefined, wifiChannels: null, wifiSiteSurvey: [] },
    { wifiClients: null, wifiChannels: {}, wifiSiteSurvey: null },
    { wifiClients: [null, undefined], wifiChannels: [null, { channel: 1 }], wifiSiteSurvey: [null, { channel: 1, bssid: 42 }] }]) {
    const result = calculateWifiScore(input);
    assert.equal(result.status, "unavailable");
    assertFactors(result, { total: null, signal: null, channel: null });
  }
  assert.deepEqual(normalizeWifiClients(null), []);
});

test("CT-02 a CT-04: forte, fraco e saturação nas duas bandas", () => {
  assert.equal(score([-55], [6]).total, 93);
  assert.equal(score([-80], [6]).signal, 25);
  for (const own of [6, 36]) {
    assert.equal(score([-55], Array(1000).fill(own), [own]).channel, 0);
  }
});

test("cobertura parcial sem duplicar cliente, canal ou rede", () => {
  const result = calculateWifiScore({
    wifiClients: [null, { mac: "a" }, { mac: " A ", rssi: -50 }, { mac: "a", rssi: -90 },
      { mac: "b", rssi: -90 }, { mac: "c", active: false }, { mac: "d" }],
    wifiChannels: [1, 1, 36].map(channel => ({ channel })),
    wifiSiteSurvey: [{ channel: 2, bssid: " aa " }, { channel: 1, bssid: "AA" }]
  });
  assert.deepEqual(result, { total: 62, signal: 50, channel: 80, status: "attention",
    coverage: { clients: 3, withRssi: 2, channels: 2, surveyed: 1 } });
});

test("classificação após arredondamento", () => {
  for (const [rssi, total, status] of [[-84,49,"critical"],[-83.6,50,"attention"],[-64,79,"attention"],[-63.6,80,"good"]]) {
    const result = score([rssi], [6]);
    assert.equal(result.total, total);
    assert.equal(result.status, status);
  }
});

test("sugere canal com menor interferência entre canais observados recentemente pela CPE", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const recommendations = recommendWifiChannels([
    { radioIndex: 1, channel: 1, bandwidth: 20, lastSeen: new Date(now) },
    { radioIndex: 1, channel: 6, bandwidth: 20, lastSeen: new Date(now - 60 * 60 * 1000) }
  ], [
    { bssid: "aa:aa:aa:aa:aa:01", channel: 1, bandwidth: 20, rssi: -45, collectedAt: new Date(now - 5 * 60 * 1000) },
    { bssid: "aa:aa:aa:aa:aa:02", channel: 6, bandwidth: 20, rssi: -90, collectedAt: new Date(now - 5 * 60 * 1000) }
  ], now);
  assert.deepEqual(recommendations, [{
    radioIndex: 1, band: "2g", currentChannel: 1, suggestedChannel: 6,
    candidatesCompared: 2, neighborsConsidered: 2, status: "recommended"
  }]);
});

test("não sugere mudança sem varredura recente nem inventa canais alternativos", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const channel = { radioIndex: 101, channel: 44, bandwidth: 80, lastSeen: new Date(now) };
  const noSurvey = recommendWifiChannels([channel], [], now);
  assert.equal(noSurvey[0].status, "no-survey");
  assert.equal(noSurvey[0].suggestedChannel, null);

  const noAlternative = recommendWifiChannels([channel], [
    { bssid: "aa:aa:aa:aa:aa:03", channel: 44, bandwidth: 80, rssi: -60, collectedAt: new Date(now) }
  ], now);
  assert.equal(noAlternative[0].status, "no-alternative");
  assert.equal(noAlternative[0].candidatesCompared, 1);
  assert.equal(noAlternative[0].suggestedChannel, null);
});

test("deduplica redes vizinhas pelo BSSID usando a leitura mais recente", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const recommendations = recommendWifiChannels([
    { radioIndex: 1, channel: 1, bandwidth: 20, lastSeen: new Date(now) },
    { radioIndex: 1, channel: 6, bandwidth: 20, lastSeen: new Date(now - 60 * 60 * 1000) }
  ], [
    { bssid: "aa:aa:aa:aa:aa:04", channel: 1, rssi: -45, collectedAt: new Date(now - 10 * 60 * 1000) },
    { bssid: "AA:AA:AA:AA:AA:04", channel: 6, rssi: -45, collectedAt: new Date(now - 2 * 60 * 1000) }
  ], now);
  assert.equal(recommendations[0].neighborsConsidered, 1);
  assert.equal(recommendations[0].suggestedChannel, 1);
});

test("converte canais primários e blocos agregados para MHz sem trocar a banda",()=>{
  assert.deepEqual([1,6,13,14,36,149,177,0,15,2412].map(channelFrequency),[2412,2437,2472,2484,5180,5745,5885,null,null,null]);
  assert.equal(channelFrequency(centerChannel(36,80)),5210);
  assert.equal(channelFrequency(centerChannel(48,80)),5210);
  assert.equal(channelFrequency(centerChannel(149,80)),5775);
  assert.equal(channelFrequency(centerChannel(11,40,[7,11])),2452);
});
