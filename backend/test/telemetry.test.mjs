import test from "node:test";
import assert from "node:assert/strict";
import { normalizeWifiChannels, normalizeSiteSurvey, readCpu, reportedReason } from "../src/telemetry.mjs";
import { sanitizeSnapshotFields } from "../src/history.mjs";

test("CPU prefere o valor recente, inclusive zero, sem inventar data", () => {
  const now = Date.now();
  const metric = { path: "Device.DeviceInfo.CPUUsage", value: 0, timestamp: new Date(now) };
  const read = (...entries) => readCpu(entries, now, 3000000);
  assert.equal(read().cpuStatus, "missing");
  assert.equal(read({...metric, value: true}).cpuStatus, "invalid");
  assert.equal(read({...metric, value: 101}).cpuStatus, "invalid");
  assert.equal(read({...metric, timestamp: null}).cpuStatus, "undated");
  assert.equal(read({...metric, timestamp: now + 1}).cpuStatus, "undated");
  const old = {...metric, timestamp: now - 6000001, value: 88};
  assert.equal(read(old).cpuStatus, "stale");
  assert.equal(read(old, metric).cpu.value, 0);
  assert.equal(read(metric, old).cpuStatus, "ready");
});

test("motivo só vale no intervalo de reboot e dentro da lista permitida", () => {
  const start = new Date(10000), end = new Date(20000);
  const reason = (timestamp, value) => reportedReason([{path:"Device.DeviceInfo.LastRebootReason", timestamp, value}],start,end);
  assert.equal(reason(11000,"power_loss"), "Energia");
  assert.equal(reason(20000,"Crash"), "Falha de software");
  assert.equal(reason(10000,"Crash"), null);
  assert.equal(reason(21000,"Crash"), null);
  assert.equal(reason(13000,"texto não reconhecido"), null);
});

test("modo desconhecido, canais TR-098 e largura efetiva TR-181", () => {
  const r = "CPE.Device.WiFi.Radio.1.", w = "CPE.InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.";
  const rows = normalizeWifiChannels({[r+"Channel"]:52,[r+"CurrentOperatingChannelBandwidth"]:"40MHz",
    [r+"OperatingChannelBandwidth"]:"Auto",[r+"AutoChannelEnable"]:"false",
    [w+"Channel"]:6,[w+"AutoChannelEnable"]:"?", "CPE.Device.WiFi.Radio.2.Channel":0});
  assert.deepEqual(rows.map(x=>[x.radioIndex,x.channel,x.bandwidth,x.isAuto]),[[1,52,40,false],[101,6,null,null]]);
});

test("uma amostra por BSSID, redes homônimas separadas, canal e RSSI validados", () => {
  const fields = {};
  function sample(i, mac, channel, signal) {
    const r = 'CPE.Device.WiFi.NeighboringWiFiDiagnostic.Result.'+i+'.';
    Object.assign(fields,{[r+'BSSID']:mac,[r+'SSID']:'Wifi',[r+'SignalStrength']:signal,[r+'Channel']:channel});
  }
  sample(1,"aa-bb-cc-dd-ee-ff",6,-78);
  sample(2,"AA:BB:CC:DD:EE:FF",6,-53);
  sample(3,"AABBCCDDEE00",11,"inválido");
  sample(4,"AABBCCDDEE01",0,-42);
  assert.deepEqual(normalizeSiteSurvey(fields).map(x=>[x.channel,x.rssi]),[[6,-53],[11,0]]);
});

test("mantém DNS TR-181 no diff sem abrir exceção para senhas", () => {
  const key = "DNS.Device.DNS.Client.Server.1.DNSServer";
  assert.deepEqual(sanitizeSnapshotFields({[key]:"192.0.2.1","DNS.Device.DNS.Client.Password":"x","CPE.Auth.Token":"x"}),{[key]:"192.0.2.1"});
});
