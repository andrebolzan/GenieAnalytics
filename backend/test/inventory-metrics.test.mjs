import test from "node:test";
import assert from "node:assert/strict";
import { devicePagePipeline, inventoryMetrics, opticalRx, radioProjection } from "../src/inventory-metrics.mjs";

test("Rx aceita dBm e preserva ausência e zero", () => {
  assert.equal(opticalRx("-31.5 dBm"), -31.5);
  assert.equal(opticalRx(" -20,1 "), -20.1);
  assert.equal(opticalRx(0), 0);
  for (const value of [null, undefined, "", "não informado", "12 mW", "Rx -25 Tx 3"]) {
    assert.equal(opticalRx(value), null);
  }
});

test("consulta de rádio usa apenas as folhas necessárias", () => {
  const projection = radioProjection([
    "Device.WiFi.AccessPoint.1.AssociatedDevice.1.SignalStrength",
    "Device.WiFi.Radio.1.Channel", "Device.WiFi.NeighboringWiFiDiagnostic.Result.1.BSSID",
    "Device.WiFi.AccessPoint.1.Security.KeyPassphrase", "Device.PPP.Interface.1.Password"
  ]);
  assert.equal(Object.keys(projection).length, 5);
  assert.ok(!Object.keys(projection).some(path => /Password|Passphrase/.test(path)));
});

test("uma leitura por página, em ordem diferente, sem transferir nota entre seriais", async () => {
  const now = Date.now();
  const rows = ["a", "b", "c", "d"].map((_id, i) => ({
    _id, _deviceId: { _SerialNumber: _id }, _lastInform: i === 2 ? null : new Date(now - i * 60000)
  }));
  const collection = { find({ _id }) {
    assert.deepEqual(_id.$in, ["a", "b", "c", "d"]);
    return { toArray: async () => [rows[1], rows[0], { ...rows[2], _deviceId: rows[0]._deviceId }] };
  }};
  const details = doc => ({
    wifiClients: [{ rssi: doc._id === "a" ? -50 : -90 }],
    wifiChannels: [{ channel: 1 }], wifiSiteSurvey: [{ bssid: "x", channel: 1 }]
  });
  const result = await inventoryMetrics(collection, rows, {}, details, 1, now);
  assert.deepEqual(result.map(row => row.wifiScore), [92, 32, null, null]);
  assert.deepEqual(result.map(row => row.online), [true, true, null, false]);
  assert.deepEqual(await inventoryMetrics(null, []), []);
});

test("a busca não pode tornar único um SN duplicado e usa o mesmo filtro para contar e paginar", () => {
  const filter = { "VirtualParameters.vLoginPPPoE._value": "cliente" };
  const stages = devicePagePipeline({}, filter, 3, 25);
  assert.ok(stages.findIndex(s => s.$match === filter) > stages.findIndex(s => s.$match?.count === 1));
  const { documents, countRows } = stages.at(-1).$facet;
  assert.deepEqual(documents.slice(1), [{ $skip: 50 }, { $limit: 25 }]);
  assert.deepEqual(countRows, [{ $count: "total" }]);
});
