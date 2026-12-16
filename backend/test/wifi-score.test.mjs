import test from "node:test";
import assert from "node:assert/strict";
import { calculateWifiScore, normalizeWifiClients } from "../src/wifi-score.mjs";

function score(signals, survey, channels = [1]) {
  return calculateWifiScore({
    wifiClients: signals.map(rssi => ({ rssi })),
    wifiChannels: channels.map(channel => ({ channel })),
    wifiSiteSurvey: survey.map((channel, i) => ({ channel, bssid: String(i) }))
  });
}

test("sinal, saturação e pesos", () => {
  assert.deepEqual(score([-30, -50], [6]), { total: 100, signal: 100, channel: 100 });
  assert.deepEqual(score([-70], [1]), { total: 62, signal: 50, channel: 80 });
  assert.deepEqual(score([-85], Array(6).fill(1)), { total: 8, signal: 13, channel: 0 });
  assert.equal(score([-100], Array(5).fill(1)).total, 0);
});

test("ausência de dados preserva componentes independentes", () => {
  assert.deepEqual(score([], [1]), { total: null, signal: null, channel: 80 });
  assert.deepEqual(score([-50], []), { total: null, signal: 100, channel: null });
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
  assert.deepEqual(calculateWifiScore({
    wifiClients, wifiChannels: [{ channel: 1 }],
    wifiSiteSurvey: ["aa", "AA"].map(bssid => ({ bssid, channel: 1 }))
  }), { total: 92, signal: 100, channel: 80 });
});
