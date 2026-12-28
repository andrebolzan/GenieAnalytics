// Apenas folhas explícitas. Nunca projetar DeviceInfo ou a configuração inteira.
const roots = ["Device.DeviceInfo.", "InternetGatewayDevice.DeviceInfo."];
export const cpuPaths = roots.flatMap(root =>
  ["CPUUsage", "CPUUsagePercentage", "CPUUtilization", "ProcessorLoad", "ProcessorUsage"]
    .flatMap(field => [root + field, root + "ProcessStatus." + field]));
export const memoryPaths = roots.flatMap(root => [
  root + "MemoryStatus.Total", root + "MemoryStatus.Free", root + "MemoryStatus.Available"
]);
export const temperaturePaths = roots.flatMap(root => [
  root + "TemperatureStatus.Temperature",
  ...Array.from({ length: 8 }, (_, index) => root + `TemperatureStatus.TemperatureSensor.${index + 1}.Value`)
]);
export const reasonPaths = roots.flatMap(root => ["LastRebootReason", "RebootReason"].map(field => root + field));

export function readCpu(entries, now, interval) {
  let status = "missing", cpu = null;
  for (const { path, value, timestamp } of entries) {
    if (!cpuPaths.includes(path)) continue;
    if (status === "missing") status = "invalid";
    if (typeof value !== "number" && !(typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()))) continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) continue;
    const time = timestamp ? new Date(timestamp).getTime() : NaN;
    const valid = Number.isFinite(time) && time <= now;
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
    const match = path.match(/^CPE\.Device\.WiFi\.NeighboringWiFiDiagnostic\.Result\.(\d+)\.(SSID|BSSID|Channel|SignalStrength|OperatingChannelBandwidth)$/);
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
