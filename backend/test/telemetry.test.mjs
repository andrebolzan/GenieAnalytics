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

import { wifiAlert, lanSettings, localDevices, readHardware } from "../src/telemetry.mjs";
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
  assert.equal(localDevices([...rows,leaf(wlan+"TotalAssociations",1)],clients,now,60000).wifiClientCount,1);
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

test("LAN e WLAN TR-098 preservam endereço, concessão, SSID e largura do bloco", () => {
  const root="InternetGatewayDevice.LANDevice.1.", wlan=root+"WLANConfiguration.5.";
  const rows=Object.entries({MACAddress:"02:00:00:00:00:11",InterfaceType:"802.11",Active:true,
    IPv6Address:"2001:db8::1",Layer2Interface:wlan,LeaseTimeRemaining:700,AddressSource:"DHCP",X_HW_RSSI:-55})
    .map(([key,value])=>({path:root+"Hosts.Host.1."+key,value,timestamp:new Date()}));
  const result=localDevices(rows,[],Date.now(),60000);
  assert.equal(result.neighbors[0].ipv6,"2001:db8::1");
  assert.equal(result.neighbors[0].leaseRemaining,700);
  assert.equal(result.wifiClients[0].rssi,-55);
  assert.equal(result.activeHosts,1);
  assert.equal(result.wiredHosts,0);
  assert.equal(lanSettings([{path:root+"LANHostConfigManagement.DHCPServerEnable",value:false}]).dhcp,false);
  const [radio]=normalizeWifiChannels(Object.fromEntries(Object.entries({Channel:36,ChannelsInUse:"48,36,40,44",SSID:"QA"})
    .map(([k,v])=>["CPE."+wlan+k,v])));
  assert.equal(radio.bandwidth,80);
  assert.equal(radio.centerChannel,42);
  assert.equal(radio.channel,36);
  assert.equal(radio.networks[0].ssid,"QA");
  assert.equal(radio.band,"5g");
  const [tr181]=normalizeWifiChannels({"CPE.Device.WiFi.Radio.2.ChannelsInUse":"11","CPE.Device.WiFi.SSID.7.LowerLayers":"Device.WiFi.Radio.2",
    "CPE.Device.WiFi.AccessPoint.4.SSIDReference":"Device.WiFi.SSID.7","CPE.Device.WiFi.SSID.7.SSID":"Teste"});
  assert.equal(tr181.networks[0].ssid,"Teste");
  assert.equal(tr181.band,"2g");
  assert.equal(tr181.bandwidth,null);
  assert.equal(tr181.primary,null);
});

test("N1 exige sinal recente do próprio cliente e evidência de repetidor",()=>{
  const now=Date.now(), prefix="Device.WiFi.AccessPoint.1.AssociatedDevice.1.";
  function read(name, rssi, age=0, active=true) {
    const mac="02:00:00:00:00:41";
    const fields={[prefix+"MACAddress"]:mac,[prefix+"SignalStrength"]:rssi,[prefix+"Active"]:active,
      "Device.Hosts.Host.1.PhysAddress":mac,"Device.Hosts.Host.1.HostName":name};
    const rows=Object.entries(fields).map(([path,value])=>({path,value,timestamp:new Date(now-(path.endsWith("SignalStrength")?age:0))}));
    const clients=normalizeWifiClients(Object.fromEntries(rows.map(x=>["WiFi."+x.path,x.value])));
    return localDevices(rows,clients,now,60000);
  }
  assert.equal(wifiAlert(read("TV",-80)),"weak-client");
  assert.equal(wifiAlert(read("WiFi-Repetidor-01",-80)),"possible-repeater");
  for (const signal of [-60,0,undefined,null]) assert.equal(wifiAlert(read("extender",signal)),null);
  assert.equal(wifiAlert(read("extender",-80,120001)),null);
  assert.equal(wifiAlert(read("extender",-80,0,false)),null);
});

test("um cliente inativo sem host LAN permanece visível. Leitura antiga não conta como ativa",()=>{
  const now=Date.now(),mac="02:00:00:00:00:87";
  const prefix="Device.WiFi.AccessPoint.1.AssociatedDevice.1.";
  const rows=[{path:prefix+"MACAddress",value:mac,timestamp:new Date(now)},
    {path:prefix+"Active",value:false,timestamp:new Date(now)}];
  const clients=normalizeWifiClients(Object.fromEntries(rows.map(x=>["WiFi."+x.path,x.value])));
  const local=localDevices(rows,clients,now,60000);
  assert.equal(local.neighbors[0].active,false);
  assert.equal(local.activeHosts,0);
  assert.equal(local.wifiClients.length,0);
  const old=localDevices(rows,[{...clients[0],active:true}],now+120001,60000);
  assert.equal(old.neighbors[0].recentlyObserved,false);
  assert.equal(old.activeHosts,null);
  assert.equal(old.wifiClientCount,null);
  assert.equal(localDevices([],[],now,60000).neighborCount,null);
});
