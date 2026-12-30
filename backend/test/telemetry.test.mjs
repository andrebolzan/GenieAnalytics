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

import { localDevices, readHardware } from "../src/telemetry.mjs";
import { normalizeWifiClients } from "../src/wifi-score.mjs";

test("TR-098 separa hosts inativos, associações zero e ausência de leitura", () => {
  const now = Date.now(), root = "InternetGatewayDevice.LANDevice.1.";
  const host = root+"Hosts.Host.1.", wlan = root+"WLANConfiguration.5.";
  const leaf = (path,value) => ({path,value,timestamp:new Date(now)});
  const rows = [leaf(host+"MACAddress","02:00:00:00:00:01"),leaf(host+"Active",false),
    leaf(host+"Layer2Interface",wlan),leaf(host+"X_HW_RSSI",0)];
  const read = (...extra) => localDevices([...rows,...extra],[],now,60000);
  assert.equal(read().neighborCount,1);
  assert.equal(read().activeHosts,0);
  assert.equal(read().wifiClientCount,null);
  assert.equal(read(leaf(wlan+"TotalAssociations",0)).wifiClientCount,0);
  assert.equal(read(leaf(host+"Active",true)).wifiClients[0].rssi,null);
  const client="WiFi."+wlan+"AssociatedDevice.1.";
  const clients=normalizeWifiClients({[client+"AssociatedDeviceMACAddress"]:rows[0].value,[client+"X_HW_RSSI"]:-61});
  assert.equal(clients[0].rssi,-61);
  assert.equal(localDevices(rows,clients,now,60000).wifiClientCount,1);
  const fields = Object.fromEntries([1,4,5,8].map(i=>["CPE."+root+"WLANConfiguration."+i+".Channel",i<5?4:149]));
  assert.deepEqual([...new Set(normalizeWifiChannels(fields).map(c=>c.channel))],[4,149]);
});

test("TR-098 prioriza CPU padrão e distingue sensores, RAM e amostras antigas", () => {
  const now=Date.now(), rows=Object.entries({
    X_HW_CpuUsed:7,"ProcessStatus.CPUUsage":25,"MemoryStatus.Total":262144,"MemoryStatus.Free":96993,
    "TemperatureStatus.TemperatureSensor.1.Name":"OPTIC","TemperatureStatus.TemperatureSensor.1.Value":54,
    "TemperatureStatus.TemperatureSensor.2.Name":"CPU","TemperatureStatus.TemperatureSensor.2.Value":78
  }).map(([field,value])=>({path:"InternetGatewayDevice.DeviceInfo."+field,value,timestamp:new Date(now)}));
  assert.equal(readCpu(rows,now,60000).cpu.value,25);
  const metrics=readHardware(rows,now,60000);
  assert.equal(metrics.ramUsedPercent,63);
  assert.equal(metrics.temperatureC,78);
  assert.equal(metrics.sensors[1].name,"OPTIC");
  const stale=readHardware(rows,now+120001,60000);
  assert.equal(stale.temperatureC,null);
  assert.equal(stale.ramUsedPercent,null);
  assert.equal(stale.ram.value,63);
});
