import test from "node:test";
import assert from "node:assert/strict";
import { devices, verify, validateSerials } from "../scripts/qa-flow.mjs";

test("100 seriais sintéticos únicos", () => {
  const rows = devices();
  assert.equal(rows.length, 100);
  assert.equal(new Set(rows.map(row => row._deviceId._SerialNumber)).size, 100);
});

test("login HTTP 200 sem sessão válida reprova QA", async t => {
  const replies = [
    [200, { status: "ok", database: "connected", history: "postgresql-connected" }],
    [401], [401], [401, { authenticated: false }],
    [200, { authenticated: true, mustChangePassword: false },
      { "set-cookie": "analytics_session=test; Path=/analytics/; HttpOnly" }],
    [401]
  ];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const [status, body = {}, headers] = replies.shift();
    if (!replies.length) assert.equal(options.headers.cookie, "analytics_session=test");
    return Response.json(body, { status, headers });
  });
  await assert.rejects(verify(31234, "fixture"), /auth\/session HTTP 401/);
  assert.equal(replies.length, 0);
});

test("limites de coleta, abandono e espectro TR-181", () => {
  const rows = devices();
  const age = row => (Date.now() - row._lastInform) / 60000;
  assert.equal(rows.filter(row => age(row) > 180).length, 20);
  assert.deepEqual(rows.filter(row => age(row) > 10080).map(row => row._deviceId._SerialNumber), ["cpe-demo-100"]);
  assert.equal(rows[0]._deviceId._SerialNumber, "cpe-demo-001");
  for (const { Device } of rows) {
    assert.equal(Device.WiFi.NeighboringWiFiDiagnostic.Result[1].SignalStrength._value, -53);
    assert.equal(Device.DeviceInfo.ProcessStatus.CPUUsage._value, 37);
  }
});

test("Fastify real bloqueia a navegação anônima antes de consultar os bancos", async t => {
  const { default: Fastify } = await import("fastify");
  const { installAuth } = await import("../src/auth.mjs");
  const app = Fastify();
  t.after(() => app.close());
  installAuth(app);
  for (const path of ["overview", "inventory/devices", "cpes/cpe-demo-001"]) {
    const url = "/analytics/api/" + path;
    app.get(url, () => ({ exposed: true }));
  }
  for (const path of ["auth/session", "overview", "inventory/devices?page=1", "cpes/cpe-demo-001"]) {
    const response = await app.inject({ url: "/analytics/api/" + path });
    assert.equal(response.statusCode, 401, path);
  }
});

test("inventário rejeita serial ausente ou repetido entre páginas mesmo com total 100", () => {
  const ids = devices().map(row => row._deviceId._SerialNumber);
  validateSerials(ids);
  for (const missing of [undefined, null, " "]) {
    assert.throws(() => validateSerials(ids.with(50, missing)), /serial ausente/);
  }
  assert.throws(() => validateSerials(ids.with(50, ids[0])), /serial duplicado/);
});

test("Fastify rejeita login incompleto sem emitir cookie ou consultar usuários", async t => {
  const { default: Fastify } = await import("fastify");
  const { installAuth } = await import("../src/auth.mjs");
  const app = Fastify();
  t.after(() => app.close());
  installAuth(app);
  for (const payload of [{}, { username: "admin" }, { password: "fixture" }]) {
    const res = await app.inject({ method: "POST", url: "/analytics/api/auth/login", payload });
    assert.equal(res.statusCode, 401);
    assert.equal(res.headers["set-cookie"], undefined);
  }
});

test("validador HTTP detecta emissão indevida, ausência e duplicação de cookies", async t => {
  const header = "analytics_session=test; Path=/analytics/; HttpOnly";
  const replies = [];
  t.mock.method(globalThis, "fetch", async () => {
    const [status, body, cookies = []] = replies.shift();
    return Response.json(body, { status, headers: cookies.map(value => ["set-cookie", value]) });
  });
  for (const [denied, accepted, error] of [
    [[header], [], /Login negado emitiu cookie/],
    [[], [], /único cookie/],
    [[], [header, header], /único cookie/],
    [[], [header.replace("HttpOnly", "Secure")], /Cookie inválido/]
  ]) {
    replies.push(
      [200, { status: "ok", database: "connected", history: "postgresql-connected" }],
      [401, {}], [401, {}, denied]
    );
    if (!denied.length) replies.push([401, { authenticated: false }], [200, {}, accepted]);
    await assert.rejects(verify(31234, "fixture"), error);
    assert.equal(replies.length, 0);
  }
});
