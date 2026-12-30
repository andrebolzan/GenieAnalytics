// Apenas folhas explícitas. Nunca projetar DeviceInfo ou a configuração inteira.
const roots = ["Device.DeviceInfo.", "InternetGatewayDevice.DeviceInfo."];
export const cpuPaths = roots.flatMap(root =>
  ["CPUUsage", "CPUUsagePercentage", "CPUUtilization", "ProcessorLoad", "ProcessorUsage"]
    .flatMap(field => [root + field, root + "ProcessStatus." + field]));
cpuPaths.push(...roots.map(root=>root+"X_HW_CpuUsed"));
export const memoryPaths = roots.flatMap(root => [
  root + "X_HW_MemUsed", root + "MemoryStatus.Total", root + "MemoryStatus.Free", root + "MemoryStatus.Available"
]);
export const temperaturePaths = roots.flatMap(root => [
  root + "TemperatureStatus.Temperature",
  ...Array.from({ length: 8 }, (_, index) => root + `TemperatureStatus.TemperatureSensor.${index + 1}.Value`)
]);
export const reasonPaths = roots.flatMap(root => ["LastRebootReason", "RebootReason"].map(field => root + field));

export function readCpu(entries, now, interval) {
  let status = "missing", cpu = null;
  for (const { path, value, timestamp } of entries.filter(x=>cpuPaths.includes(x.path)).sort((a,b)=>cpuPaths.indexOf(a.path)-cpuPaths.indexOf(b.path))) {
    if (!cpuPaths.includes(path)) continue;
    if (status === "missing") status = "invalid";
    if (typeof value !== "number" && !(typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()))) continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) continue;
    const time = timestamp ? new Date(timestamp).getTime() : NaN;
    const valid = time>0 && time <= now;
    if (cpu && (!valid || (cpu.timestamp && Date.parse(cpu.timestamp) >= time))) continue;
    cpu = { path, value: n, timestamp: valid ? new Date(time).toISOString() : null };
    status = !valid ? "undated" : now - time > 2 * interval ? "stale" : "ready";
  }
  return { cpu, cpuStatus: status };
}

// Só atribuir um motivo informado pela CPE no intervalo da queda de uptime.
export function reportedReason(entries, previousAt, observedAt) {
  const labels = new Map([
    ["power", "Energia"], ["power loss", "Energia"], ["power failure", "Energia"],
    ["power cycle", "Ciclo de energia"], ["crash", "Falha de software"],
    ["watchdog", "Watchdog"], ["manual", "Manual"], ["firmware upgrade", "Atualização de firmware"]
  ]);
  let latest = new Date(previousAt).getTime(), reason = null;
  for (const { path, timestamp, value } of entries) {
    if (!reasonPaths.includes(path) || !timestamp) continue;
    const time = new Date(timestamp).getTime();
    if (!(time > latest && time <= observedAt.getTime())) continue;
    latest = time;
    reason = labels.get(String(value).trim().toLowerCase().replace(/[_-]+/g, " ")) ?? null;
  }
  return reason;
}

function bandwidth(value) {
  const match = String(value).trim().match(/^(20|40|80|160|320)(?:\s*MHz)?$/i);
  return match ? Number(match[1]) : null;
}
function channelNumber(value) {
  const n = /^\d+$/.test(String(value).trim()) ? Number(value) : 0;
  return n >= 1 && n <= 233 ? n : 0;
}
function automatic(value) {
  if (/^(true|enabled|1)$/i.test(String(value).trim())) return true;
  if (/^(false|disabled|0)$/i.test(String(value).trim())) return false;
  return null;
}

export function normalizeWifiChannels(fields) {
  const radios = new Map();
  for (const [path, value] of Object.entries(fields)) {
    const match = path.match(/^CPE\.(Device\.WiFi\.Radio|InternetGatewayDevice\.LANDevice\.1\.WLANConfiguration)\.(\d+)\.(Channel|CurrentOperatingChannelBandwidth|OperatingChannelBandwidth|AutoChannelEnable)$/);
    if (!match) continue;
    const index = Number(match[2]) + (match[1].startsWith("Device.") ? 0 : 100);
    if (!radios.has(index)) radios.set(index, {});
    radios.get(index)[match[3]] = value;
  }
  return [...radios].map(([radioIndex, row]) => {
    const channel = channelNumber(row.Channel);
    return { radioIndex, channel, bandwidth: bandwidth(row.CurrentOperatingChannelBandwidth) ?? bandwidth(row.OperatingChannelBandwidth),
      isAuto: automatic(row.AutoChannelEnable), isDfs: channel >= 52 && channel <= 144 };
  }).filter(row => row.channel);
}

export function normalizeSiteSurvey(fields) {
  const scans = new Map(), networks = new Map();
  for (const [path, value] of Object.entries(fields)) {
    const match = path.match(/^CPE\.(?:Device|InternetGatewayDevice\.LANDevice\.1)\.WiFi\.NeighboringWiFiDiagnostic\.Result\.(\d+)\.(SSID|BSSID|Channel|SignalStrength|OperatingChannelBandwidth)$/);
    if (!match) continue;
    if (!scans.has(match[1])) scans.set(match[1], {});
    scans.get(match[1])[match[2]] = value;
  }
  for (const row of scans.values()) {
    const mac = String(row.BSSID ?? "").trim().replace(/[:-]/g, "").toUpperCase();
    const channel = channelNumber(row.Channel);
    if (!channel || !/^[A-F0-9]{12}$/.test(mac) || /^(0{12}|F{12})$/.test(mac)) continue;
    const bssid = mac.match(/../g).join(":");
    const signal = Number(row.SignalStrength);
    const rssi = Number.isInteger(signal) && signal >= -100 && signal < 0 ? signal : 0;
    const previous = networks.get(bssid);
    if (!previous || (rssi && (!previous.rssi || rssi > previous.rssi))) {
      networks.set(bssid, { ssid: String(row.SSID ?? "").slice(0, 128), bssid, channel, rssi, bandwidth: bandwidth(row.OperatingChannelBandwidth) });
    }
  }
  return [...networks.values()];
}

// Keep the source time separate from the time at which Analytics read MongoDB.
export function sampleTime(value, now=Date.now()) {
  const ms=value ? new Date(value).getTime() : NaN;
  return ms>0 && ms<=now ? new Date(ms).toISOString() : null;
}
function numeric(value) {
  if (typeof value==="number" && Number.isFinite(value)) return value;
  return typeof value==="string" && /^-?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : null;
}
export const sensorNames=temperaturePaths.filter(p=>p.endsWith(".Value")).map(p=>p.replace(/Value$/,"Name"));
export function readHardware(entries,now,interval) {
  const byPath=new Map(entries.map(x=>[x.path,x]));
  const measurements=[];
  for (const root of roots) {
    const total=byPath.get(root+"MemoryStatus.Total"), size=numeric(total?.value);
    for (const field of ["Free","Available"]) {
      const free=byPath.get(root+"MemoryStatus."+field), remaining=numeric(free?.value);
      if (!(size>0 && remaining!=null && remaining>=0 && remaining<=size)) continue;
      const a=sampleTime(total.timestamp,now), b=sampleTime(free.timestamp,now);
      measurements.push({value:Math.round(1000*(size-remaining)/size)/10,path:free.path,timestamp:a&&b?(a<b?a:b):null});
    }
    const vendor=byPath.get(root+"X_HW_MemUsed"), value=numeric(vendor?.value);
    if (value!=null && value>=0 && value<=100)
      measurements.push({value,path:vendor.path,timestamp:sampleTime(vendor.timestamp,now)});
  }
  const newest=(a,b)=>(Date.parse(b.timestamp)||0)-(Date.parse(a.timestamp)||0);
  const ram=measurements.sort(newest)[0] || null;
  const sensors=[];
  for (const path of temperaturePaths) {
    const entry=byPath.get(path), value=numeric(entry?.value);
    if (value==null || value< -40 || value>150) continue;
    const label=byPath.get(path.replace(/Value$/,"Name"))?.value;
    const name=typeof label==="string" && /^(CPU|OPTIC|WIFI|SYSTEM|CHIP|BOARD|SOC)$/i.test(label) ? label.toUpperCase() :
      "Sensor "+(path.match(/\.(\d+)\.Value$/)?.[1] || "interno");
    sensors.push({name,path,value,timestamp:sampleTime(entry.timestamp,now)});
  }
  const ready=m=>!!m?.timestamp && now-Date.parse(m.timestamp)<=2*interval;
  sensors.sort((a,b)=>Number(ready(b))-Number(ready(a)) || Number(b.name==="CPU")-Number(a.name==="CPU") || newest(a,b));
  return {ram,sensors,ramUsedPercent:ready(ram)?ram.value:null,temperatureC:ready(sensors[0])?sensors[0].value:null};
}

const macKey=mac=>String(mac||"").replace(/[:-]/g,"").toLowerCase();
const bool=value=>/^(true|1|enabled)$/i.test(String(value))?true:/^(false|0|disabled)$/i.test(String(value))?false:null;
export function localDevices(entries,associated,now,interval) {
  const hosts=new Map(), byMac=new Map(), wifi=new Map(), totals=new Map();
  const seen=new Map();
  let reportedHosts=null;
  for (const {path,value,timestamp} of entries) {
    if (/\.AssociatedDevice\.\d+\.(?:MACAddress|AssociatedDeviceMACAddress)$/.test(path))
      seen.set(macKey(value),sampleTime(timestamp,now));
    if (path.endsWith(".Hosts.HostNumberOfEntries")) reportedHosts=numeric(value);
    const count=path.match(/\.(?:WLANConfiguration|AccessPoint)\.(\d+)\.(?:TotalAssociations|AssociatedDeviceNumberOfEntries)$/);
    if (count && Number.isInteger(numeric(value)) && numeric(value)>=0) totals.set(count[1],numeric(value));
    const match=path.match(/^((?:InternetGatewayDevice\.LANDevice\.1|Device)\.Hosts\.Host|Device\.DHCPv4\.Server\.Pool\.\d+\.Client)\.(\d+)\.(\w+)$/);
    if (!match) continue;
    const key=match[1]+"."+match[2], field=match[3];
    if (!hosts.has(key)) hosts.set(key,{source:path.includes(".DHCPv4.")?"dhcp_client":path.startsWith("Device.")?"tr181_hosts":"tr098_hosts"});
    const host=hosts.get(key);
    host[field]=value;
    if (["Active","PhysAddress","MACAddress","Chaddr"].includes(field)) {
      const time=sampleTime(timestamp,now);
      if (time && (!host.lastSeen || time>host.lastSeen)) host.lastSeen=time;
    }
  }
  for (const host of hosts.values()) {
    const mac=host.PhysAddress||host.MACAddress||host.Chaddr, key=macKey(mac);
    if (!/^[0-9a-f]{12}$/.test(key) || /^(0{12}|f{12})$/.test(key)) continue;
    const active=bool(host.Active), ap=String(host.Layer2Interface||"").match(/(?:WLANConfiguration|AccessPoint)\.(\d+)/)?.[1];
    const wireless=!!ap || /wi-?fi|wireless|802\.11|wlan/i.test(host.InterfaceType||"");
    const recentlyObserved=!!host.lastSeen && now-Date.parse(host.lastSeen)<=2*interval;
    const record={mac,active,source:host.source,ip:host.IPAddress||null,hostname:host.HostName||host.Hostname||null,
      interfaceType:host.InterfaceType || (wireless?"Wi-Fi":null),lastSeen:host.lastSeen||null,recentlyObserved,accessPoint:ap||null,wireless};
    if (!byMac.has(key) || host.source!=="dhcp_client") byMac.set(key,record);
    if (active===true && wireless && (!ap || totals.get(ap)!==0)) {
      const signal=numeric(host.X_HW_RSSI);
      wifi.set(key,{...record,rssi:signal>=-100 && signal<=-1?signal:null});
    }
  }
  for (const client of associated) {
    const key=macKey(client.mac);
    if (!key || client.active===false || totals.get(String(client.accessPoint))===0) continue;
    const host=byMac.get(key);
    const lastSeen=seen.get(key)||host?.lastSeen||null;
    wifi.set(key,{...client,lastSeen,ip:client.ip||host?.ip||null,rssi:client.rssi??wifi.get(key)?.rssi??null,
      active:true,recentlyObserved:!!lastSeen && now-Date.parse(lastSeen)<=2*interval});
  }
  const neighbors=[...byMac.values()],wifiClients=[...wifi.values()];
  const reported=totals.size ? [...totals.values()].reduce((n,v)=>n+v,0) : null;
  return {neighbors,wifiClients,neighborCount:neighbors.length || (reportedHosts===0?0:null),
    activeHosts:neighbors.some(h=>h.active!=null)?neighbors.filter(h=>h.active).length:null,
    wifiClientCount:wifiClients.length || reported,reportedAssociations:reported};
}
