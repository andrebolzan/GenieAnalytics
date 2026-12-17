import test from "node:test";
import assert from "node:assert/strict";
import { canSampleUptime, eligibleSerial, readUptime, rebootDrop, uptimePaths, uptimeSeconds } from "../src/uptime.mjs";

test("segundos inteiros, zero e durações compostas", () => {
  for (const [input, expected] of [
    [0, 0], ["0", 0], ["0m 0s", 0], [45, 45], [" 0045 ", 45], ["3m 5s", 185],
    ["1d 2h 3m 4s", 93784], ["2H5S", 7205], ["4294967295", 4294967295]
  ]) assert.equal(uptimeSeconds(input), expected);
});

test("ausência, formato inválido e excesso de precisão não geram zero", () => {
  for (const input of [null, undefined, "", "  ", false, [], {}, NaN, Infinity, -1, 1.5,
    "-1s", "1.2", "1e3", "0x10", "m", "1h2h", "3s2m", "1d lixo", "9007199254740992", "9007199254740991d"])
    assert.equal(uptimeSeconds(input), null, String(input));
});

test("projeção e leitura preservam caminho e valor original na raiz, TR-098 e TR-181", () => {
  for (const path of ["UpTime", "uptime", "Device.DeviceInfo.Uptime", "InternetGatewayDevice.DeviceInfo.UpTime"]) {
    assert.ok(uptimePaths.includes(path));
    assert.deepEqual(readUptime([{ path: "LastUptime", value: 42 }, { path: "UPTIME", value: "" }, { path, value: "2m" }]),
      { uptime: "2m", uptimeMetric: { path, seconds: 120 } });
  }
  assert.deepEqual(readUptime([]), { uptime: null, uptimeMetric: null });
  assert.deepEqual(readUptime([{ path: "Uptime", value: "?" }]), { uptime: "?", uptimeMetric: null });
});

test("ignora serial ausente, duplicado no inventário ou repetido na coleta", () => {
  const duplicates = new Set(["A"]), seen = new Set(["B"]);
  for (const sn of [undefined, null, "", " ", 123, "A", "B"]) assert.equal(eligibleSerial(sn, duplicates, seen), false);
  assert.equal(eligibleSerial("C", duplicates, seen), true);
});

const now = new Date(5000);
const metric = readUptime([{ path: "UpTime", value: "0s" }]).uptimeMetric;

test("somente amostras recentes válidas atualizam uptime, inclusive zero", () => {
  const recent = new Date(4000);
  assert.equal(canSampleUptime(true, recent, now, metric, 1000), true);
  for (const [online, inform, value] of [[false, recent, metric], [true, null, metric],
    [true, new Date(3999), metric], [true, new Date(5001), metric], [true, recent, null],
    [true, recent, { path: "UpTime", seconds: null }]])
    assert.equal(canSampleUptime(online, inform, now, value, 1000), false);
});

test("reboot exige queda de 120 segundos no mesmo caminho em amostras recentes e ordenadas", () => {
  const previous = { uptimeSeconds: "120", sampledAt: new Date(4000), parameterPath: metric.path };
  assert.equal(rebootDrop(previous, metric, now, 1000), 120);
  for (const change of [{ uptimeSeconds: "119" }, { parameterPath: "Device.DeviceInfo.UpTime" },
    { sampledAt: new Date(3999) }, { sampledAt: now }, { sampledAt: new Date(5001) }])
    assert.equal(rebootDrop({ ...previous, ...change }, metric, now, 1000), null);
});
