import assert from "node:assert/strict";

import fixture from "./fixture.cjs";
export const devices = fixture.devices;

export function validateSerials(serials) {
  assert.equal(serials.length, 100);
  assert(serials.every(sn => typeof sn === "string" && sn.trim()), "serial ausente");
  assert.equal(new Set(serials).size, 100, "serial duplicado");
  assert.deepEqual(serials.slice().sort(), devices().map(d => d._deviceId._SerialNumber));
}

export async function verify(port, password) {
  assert(Number.isInteger(port) && port > 1024 && port <= 65535);
  let cookie;
  async function request(path, status = 200, body, verb) {
    const response = await fetch(`http://127.0.0.1:${port}/analytics/api/${path}`, {
      redirect: "error", signal: AbortSignal.timeout(35000),
      headers: { ...(cookie && { cookie }), ...(body && { "content-type": "application/json" }) },
      method: verb || (body ? "POST" : "GET"), body: JSON.stringify(body)
    });
    assert.equal(response.status, status, path + " HTTP " + response.status);
    if (path === "auth/login" && status === 401) {
      assert(!response.headers.has("set-cookie"), "Login negado emitiu cookie");
    }
    if (path === "auth/login" && status === 200) {
      assert.equal(response.headers.getSetCookie().length, 1, "Esperado um único cookie de sessão");
      const header = response.headers.get("set-cookie") || "";
      assert(/^analytics_session=[\w-]+;/.test(header) && /; Path=\/analytics\/;/i.test(header)
        && /; HttpOnly/i.test(header) && !/; Secure/i.test(header), "Cookie inválido para HTTP QA");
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
  for (let i = 0; i < 30; i++) {
    if ((await request("health")).collection?.lastCompleteAt) break;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  const lifecycle = await request("cpes/lifecycle-summary");
  assert.deepEqual([lifecycle.tracked, lifecycle.online, lifecycle.abandoned], [100, 80, 1]);
  for (const path of ["distribution", "data-quality",
    "cpes/stability-summary", "cpes/wifi-summary", "cpes/firmware-compliance"]) {
    assert.ok(await request(path));
  }
  const dashboard=await request("dashboard");
  assert.equal(dashboard.total,100);
  assert.equal(dashboard.distribution.reduce((n,row)=>n+row.total,0),100);
  const groupedReport=await request("reports/preview",200,{dataset:"devices",fields:["id"],groupBy:"manufacturer",limit:2});
  assert.equal(groupedReport.uniqueDevices,100);
  assert.deepEqual(groupedReport.rows.map(x=>x.count).sort(),[20,80]);
  const sessions=await request("sessions");
  assert.ok(sessions.users.some(u=>u.username==="admin" && u.profile==="admin" && u.connections>=1));
  assert.doesNotMatch(JSON.stringify(sessions),/token|password|cookie|sessionId/i);
  const settings=await request("admin/backups");
  const policies=structuredClone(settings.policies);
  policies.postgresql={frequency:"daily",time:"02:10",directory:"/backups/postgresql",retentionDays:7,armed:false,recipient:""};
  await request("admin/backups",200,{policies},"PUT");
  assert.deepEqual((await request("admin/backups")).policies,policies);
  policies.mongodb.directory="/qa/../invalid";
  await request("admin/backups",400,{policies},"PUT");
  await request("admin/backups/files?directory=%2Fetc",400);
  await request("admin/backups/postgresql/run",403,{confirm:"postgresql"},"POST");
  await request("admin/backups",200,settings,"PUT");
  assert.ok(!JSON.stringify(await request("settings")).includes("policies"));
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
  assert.deepEqual(history.events, []); // No login change in the synthetic inventory.
  assert.equal(detail.actionsAvailable, false);
  for (const action of ["summon", "reboot"]) {
    const blocked = await request("cpes/cpe-demo-001/actions/" + action, 403, {});
    assert.equal(blocked.status, "failed");
    assert.equal(blocked.accepted, false);
    assert.equal(blocked.taskId, null);
  }
  for (const kind of ["tasks","faults"]) {
    const list = await request("inventory/" + kind + "?sn=cpe-demo-001&search=QA&order=asc");
    assert.equal(list.writable, false);
    await request("inventory/" + kind + "/actions/" + (kind === "tasks" ? "retry" : "clear"), 403, {});
  }
  assert.ok(Array.isArray((await request("cpes/cpe-demo-001/operations")).items));
  const report = await request("admin/services");
  assert.equal(report.services.filter(s => s.status === "up").length, 2);
  await request("admin/connections/test", 403, { uri: "mongodb://blocked.invalid/other" });
  await request("cpes/map/points");
  await request("cpes/cpe-demo-001/diagnostic");
  assert.equal((await request("cpes/cpe-demo-001/ids")).sn, serials[0]);
  await request("cpes/cpe-demo-001/traffic?hours=24");
  const wifi = await request("cpes/" + serials[0] + "/wifi-analysis");
  assert.ok(wifi.survey.some(row => row.channel === 11 && row.rssi === -53));
  console.log("API inventário=100 online=80 offline=20 abandono=1 CPU=37 canal=11");
  await request("auth/logout", 200, {});
  assert.equal((await request("auth/session", 401)).authenticated, false);
  await request("overview", 401);
  cookie = null;
  const acs = await request("auth/login", 200, { source: "genieacs", username: "operador", password: "Genie-QA-123" });
  assert.equal(acs.authSource, "genieacs");
  assert.equal((await request("auth/session")).deviceProfile, "atendimento");
  await request("admin/services", 403);
  for (const path of ["sessions","admin/backups","equipment-catalog","dashboard"]) await request(path,403);
  await request("inventory/tasks", 403);
  await request("inventory/faults", 403);
  await request("cpes/cpe-demo-001/operations", 403);
  await request("cpes/map/points", 403);
  await request("cpes/cpe-demo-001/actions/reboot", 403, {});
  await request("auth/logout", 200, {});
}
