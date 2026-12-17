import assert from "node:assert/strict";

export function devices() {
  return Array.from({ length: 100 }, (_, i) => {
    const serial = "cpe-demo-" + String(i + 1).padStart(3, "0");
    const minutes = i === 99 ? 8 * 1440 : i >= 80 ? 240 : i;
    const inform = new Date(Date.now() - minutes * 60000);
    const param = _value => ({ _value, _timestamp: inform });
    return {
      _id: "020000-Router-" + serial,
      _deviceId: { _SerialNumber: serial, _Manufacturer: i < 80 ? "QA" : "Lab", _ProductClass: "Router", _OUI: "020000" },
      _lastInform: inform,
      Device: {
        DeviceInfo: { SerialNumber: param(serial), SoftwareVersion: param("1.0"), ProcessStatus: { CPUUsage: param(37) } },
        WiFi: {
          Radio: { 1: { Channel: param(6), OperatingChannelBandwidth: param("20MHz") } },
          NeighboringWiFiDiagnostic: { Result: { 1: {
            SSID: param("Lab"), BSSID: param("02:00:00:00:00:11"), Channel: param(11),
            SignalStrength: param(-53), OperatingChannelBandwidth: param("20MHz")
          } } }
        }
      }
    };
  });
}

export function validateSerials(serials) {
  assert.equal(serials.length, 100);
  assert(serials.every(sn => typeof sn === "string" && sn.trim()), "serial ausente");
  assert.equal(new Set(serials).size, 100, "serial duplicado");
  assert.deepEqual(serials.slice().sort(), devices().map(d => d._deviceId._SerialNumber));
}

export async function verify(port, password) {
  assert(Number.isInteger(port) && port > 1024 && port <= 65535);
  let cookie;
  async function request(path, status = 200, body) {
    const response = await fetch(`http://127.0.0.1:${port}/analytics/api/${path}`, {
      redirect: "error", signal: AbortSignal.timeout(35000),
      headers: { ...(cookie && { cookie }), ...(body && { "content-type": "application/json" }) },
      method: body ? "POST" : "GET", body: JSON.stringify(body)
    });
    assert.equal(response.status, status, path + " HTTP " + response.status);
    if (path === "auth/login" && status === 401) {
      assert(!response.headers.has("set-cookie"), "Login negado emitiu cookie");
    }
    if (path === "auth/login" && status === 200) {
      assert.equal(response.headers.getSetCookie().length, 1, "Esperado um único cookie de sessão");
      const header = response.headers.get("set-cookie") || "";
      assert(/^analytics_session=[\w-]+;/.test(header) && /; Path=\/analytics\/;/i.test(header)
        && /; HttpOnly/i.test(header) && !/; Secure/i.test(header), "Cookie inválido para HTTP DEV");
      cookie = header.split(";")[0];
    }
    const data = await response.json();
    console.log(status, path);
    return data;
  }
  const health = await request("health");
  assert.equal(health.status, "ok");
  assert.equal(health.database, "connected");
  assert.equal(health.history, "postgresql-connected");
  await request("overview", 401);
  await request("auth/login", 401, { username: "admin", password: password + "!" });
  assert.equal((await request("auth/session", 401)).authenticated, false);
  const login = await request("auth/login", 200, { username: "admin", password });
  assert.equal(login.authenticated, true);
  assert.equal(login.mustChangePassword, false);
  const session = await request("auth/session");
  assert.equal(session.authenticated, true);
  assert.equal(session.username, "admin");
  assert.equal(session.role, "admin");
  assert.equal((await request("overview")).inventory.devices, 100);
  const lifecycle = await request("cpes/lifecycle-summary");
  assert.deepEqual([lifecycle.tracked, lifecycle.online, lifecycle.abandoned], [100, 80, 1]);
  for (const path of ["distribution", "data-quality",
    "cpes/stability-summary", "cpes/wifi-summary", "cpes/firmware-compliance"]) {
    assert.ok(await request(path));
  }
  const serials = [];
  for (const page of [1, 2]) {
    const inventory = await request("inventory/devices?limit=50&page=" + page);
    assert.equal(inventory.total, 100);
    assert.equal(inventory.items.length, 50);
    serials.push(...inventory.items.map(item => item.serial));
  }
  validateSerials(serials);
  serials.sort();
  const match = await request("inventory/devices?search=cpe-demo-001");
  assert.equal(match.total, 1);
  assert.equal(match.items[0].serial, serials[0]);
  assert.equal((await request("inventory/devices?manufacturer=Lab&model=Router")).total, 20);
  assert.equal((await request("inventory/devices?model=Unknown")).total, 0);
  const detail = await request("cpes/" + serials[0]);
  assert.equal(detail.cpe.serial, serials[0]);
  assert.equal(detail.historyAvailable, true);
  assert.ok(detail.cpuHistory.some(row => row.value === 37 && Number.isFinite(Date.parse(row.timestamp))));
  const history = await request("cpes/" + serials[0] + "/history");
  assert.equal(history.sn, serials[0]);
  assert.equal(history.events.filter(event => event.eventType === "first_seen").length, 1);
  const wifi = await request("cpes/" + serials[0] + "/wifi-analysis");
  assert.ok(wifi.survey.some(row => row.channel === 11 && row.rssi === -53));
  console.log("API inventário=100 online=80 offline=20 abandono=1 CPU=37 canal=11");
  await request("auth/logout", 200, {});
  assert.equal((await request("auth/session", 401)).authenticated, false);
  await request("overview", 401);
}
