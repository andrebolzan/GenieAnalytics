export const validRssi = value => Number.isFinite(value) && value >= -100 && value <= -1;

export function normalizeWifiClients(fields) {
  const clients = new Map();
  for (const [path, value] of Object.entries(fields ?? {})) {
    const match = path.match(/^WiFi\.(.*AssociatedDevice\.(\d+)\.(Active|MACAddress|IPAddress|SignalStrength|X_RSSI|LastDataDownlinkRate|LastDataUplinkRate))$/);
    if (!match) continue;
    const [, fullPath, , field] = match;
    const apMatch = fullPath.match(/(?:AccessPoint|WLANConfiguration)\.(\d+)\.AssociatedDevice/);
    const clientMatch = fullPath.match(/AssociatedDevice\.(\d+)\./);
    if (!apMatch || !clientMatch) continue;
    const key = `${apMatch[1]}:${clientMatch[1]}`;
    if (!clients.has(key)) clients.set(key, { accessPoint: apMatch[1], mac: "", ip: null, rssi: null, reportedSignal: null, xRssi: null, downlinkRate: null, uplinkRate: null });
    const client = clients.get(key);
    if (field === "Active") client.active = !/^(false|0|disabled)$/i.test(String(value).trim());
    if (field === "MACAddress") client.mac = typeof value === "string" ? value.trim() : "";
    if (field === "IPAddress") client.ip = String(value);
    if (field === "SignalStrength") { const parsed = Number(value); client.reportedSignal = validRssi(parsed) ? parsed : null; }
    if (field === "X_RSSI") { const parsed = Number(value); client.xRssi = validRssi(parsed) ? parsed : null; }
    if (field === "LastDataDownlinkRate") { const parsed = Number(value); client.downlinkRate = Number.isFinite(parsed) ? parsed : null; }
    if (field === "LastDataUplinkRate") { const parsed = Number(value); client.uplinkRate = Number.isFinite(parsed) ? parsed : null; }
  }
  return [...clients.values()].filter(client => client.mac).map(({ reportedSignal, xRssi, ...client }) => ({ ...client, rssi: xRssi ?? reportedSignal ?? null }));
}

function band(channel) {
  if (!Number.isInteger(channel)) return null;
  if (channel >= 1 && channel <= 14) return "2g";
  if (channel >= 32 && channel <= 177) return "5g";
  return null;
}

function average(points) {
  return points.length ? Math.round(points.reduce((sum, n) => sum + n, 0) / points.length) : null;
}

export function wifiRows(value) {
  return Array.isArray(value) ? value.filter(row => row && typeof row === "object" && !Array.isArray(row)) : [];
}

function identifier(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

// GA-007: use only the current observation. See docs/GA-007.md.
export function calculateWifiScore(observation = {}) {
  const { wifiClients = [], wifiChannels = [], wifiSiteSurvey = [] } = observation ?? {};
  const clients = new Map();
  for (const client of wifiRows(wifiClients)) {
    if (/^(false|0|disabled)$/i.test(String(client.active).trim())) continue;
    const key = identifier(client.mac) || client;
    if (!clients.has(key)) clients.set(key, null);
    if (clients.get(key) === null && validRssi(client.rssi)) clients.set(key, client.rssi);
  }
  const signals = [...clients.values()].filter(validRssi);
  const signal = average(signals.map(rssi => Math.min(100, Math.max(0, (rssi + 90) * 2.5))));
  const channels = new Set(wifiRows(wifiChannels).map(item => item.channel).filter(band));
  const survey = wifiRows(wifiSiteSurvey);
  const points = [];
  for (const own of channels) {
    const frequency = band(own);
    const weights = new Map();
    for (const { channel, bssid } of survey) {
      const key = identifier(bssid);
      if (!key || band(channel) !== frequency) continue;
      const distance = Math.abs(channel - own);
      const weight = frequency === "2g" ? Math.max(0, 1 - distance / 5) : Number(distance === 0);
      weights.set(key, Math.max(weights.get(key) ?? 0, weight));
    }
    if (!weights.size) continue;
    const density = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
    points.push(Math.max(0, 100 - 20 * density));
  }
  const channel = average(points);
  const total = signal === null || channel === null ? null : Math.round((6 * signal + 4 * channel) / 10);
  const status = total === null ? "unavailable" : total >= 80 ? "good" : total >= 50 ? "attention" : "critical";
  return {
    total, signal, channel, status,
    coverage: { clients: clients.size, withRssi: signals.length, channels: channels.size, surveyed: points.length }
  };
}
