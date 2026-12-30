export const validRssi = value => Number.isFinite(value) && value >= -100 && value <= -1;

export function normalizeWifiClients(fields) {
  const clients = new Map();
  for (const [path, value] of Object.entries(fields ?? {})) {
    const canonical = path.replace(/\.X_HW_TxRate$/, ".LastDataDownlinkRate")
      .replace(/\.X_HW_RxRate$/, ".LastDataUplinkRate").replace(/\.AssociatedDeviceMACAddress$/, ".MACAddress")
      .replace(/\.AssociatedDeviceIPAddress$/, ".IPAddress").replace(/\.X_HW_RSSI$/, ".X_RSSI");
    const match = canonical.match(/^WiFi\.(.*AssociatedDevice\.(\d+)\.(Active|MACAddress|IPAddress|SignalStrength|X_RSSI|LastDataDownlinkRate|LastDataUplinkRate))$/);
    if (!match) continue;
    const [, fullPath, , field] = match;
    const apMatch = fullPath.match(/(?:AccessPoint|WLANConfiguration)\.(\d+)\.AssociatedDevice/);
    const clientMatch = fullPath.match(/AssociatedDevice\.(\d+)\./);
    if (!apMatch || !clientMatch) continue;
    const key = `${apMatch[1]}:${clientMatch[1]}`;
    if (!clients.has(key)) clients.set(key, { stationKey:key, accessPoint: apMatch[1], mac: "", ip: null, rssi: null, reportedSignal: null, xRssi: null, downlinkRate: null, uplinkRate: null });
    const client = clients.get(key);
    if (field === "Active") client.active = !/^(false|0|disabled)$/i.test(String(value).trim());
    if (field === "MACAddress") client.mac = typeof value === "string" ? value.trim() : "";
    if (field === "IPAddress") client.ip = String(value);
    if (field === "SignalStrength") { const parsed = Number(value); client.reportedSignal = validRssi(parsed) ? parsed : null; }
    if (field === "X_RSSI") { const parsed = Number(value); client.xRssi = validRssi(parsed) ? parsed : null; }
    if (field === "LastDataDownlinkRate" && (!path.endsWith("TxRate") || client.downlinkRate==null)) { const parsed = Number(value); client.downlinkRate = Number.isFinite(parsed) && parsed>0 ? parsed : null;
      client.downlinkUnit = path.endsWith("TxRate") ? null : "kb/s"; }
    if (field === "LastDataUplinkRate" && (!path.endsWith("RxRate") || client.uplinkRate==null)) { const parsed = Number(value); client.uplinkRate = Number.isFinite(parsed) && parsed>0 ? parsed : null;
      client.uplinkUnit = path.endsWith("RxRate") ? null : "kb/s"; }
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

const WIFI_CHANNEL_OBSERVATION_MS = 24 * 60 * 60 * 1000;
const WIFI_CHANNEL_CANDIDATE_MS = 30 * 24 * 60 * 60 * 1000;

function dateMillis(value) {
  const parsed = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function channelWidth(value) {
  const width = Number(value);
  return [20, 40, 80, 160].includes(width) ? width : 20;
}

export function channelFrequency(channel) {
  if (!band(channel)) return null;
  if (channel === 14) return 2484;
  return channel <= 13 ? 2407 + channel * 5 : 5000 + channel * 5;
}

// In 5 GHz a bonded block has a fixed centre. In 2.4 GHz the secondary
// channel can be above or below the primary, so only trust ChannelsInUse.
export function centerChannel(channel, width, occupied = []) {
  if (occupied.length>1 && occupied.length*20===width && occupied.includes(channel) &&
      occupied.every((n,i)=>n===occupied[0]+4*i))
    return (occupied[0]+occupied.at(-1))/2;
  if (band(channel)!=="5g" || ![40,80,160].includes(width)) return channel;
  const size = width/20;
  for (const [start,end] of [[36,64],[100,144],[149,177]]) {
    if (channel<start || channel>end || (channel-start)%4) continue;
    const first = start + Math.floor((channel-start)/(4*size))*4*size;
    const last = first+4*(size-1);
    if (last<=end) return (first+last)/2;
  }
  return channel;
}

function interference(candidate, neighbors) {
  const candidateWidth = channelWidth(candidate.bandwidth);
  return neighbors.reduce((score, neighbor) => {
    const reach = (candidateWidth + channelWidth(neighbor.bandwidth)) / 2;
    const distance = Math.abs(channelFrequency(centerChannel(candidate.channel, candidateWidth)) - channelFrequency(centerChannel(neighbor.channel, neighbor.bandwidth)));
    const overlap = Math.max(0, 1 - distance / reach);
    const signalWeight = Math.max(0.05, (neighbor.rssi + 100) / 70);
    return score + overlap * signalWeight;
  }, 0);
}

/**
 * Estimate the least occupied channel per radio using only channels that the CPE
 * reported in the last 30 days and distinct neighbor BSSIDs seen in the last day.
 * This function returns guidance only; it never writes configuration to GenieACS.
 */
export function recommendWifiChannels(channelHistory = [], survey = [], now = Date.now()) {
  const currentTime = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const records = wifiRows(channelHistory).flatMap(item => {
    const radioIndex = Number(item.radioIndex);
    const channel = Number(item.channel);
    const seenAt = dateMillis(item.lastSeen) ?? dateMillis(item.changedAt);
    if (!Number.isInteger(radioIndex) || !Number.isInteger(channel) || !band(channel) || seenAt === null) return [];
    return [{ radioIndex, channel, bandwidth: item.bandwidth, seenAt }];
  });

  const latestByRadio = new Map();
  const candidatesByRadio = new Map();
  for (const record of records) {
    const current = latestByRadio.get(record.radioIndex);
    if (!current || record.seenAt > current.seenAt) latestByRadio.set(record.radioIndex, record);
    if (record.seenAt < currentTime - WIFI_CHANNEL_CANDIDATE_MS) continue;
    let candidates = candidatesByRadio.get(record.radioIndex);
    if (!candidates) candidatesByRadio.set(record.radioIndex, candidates = new Map());
    const existing = candidates.get(record.channel);
    if (!existing || record.seenAt > existing.seenAt) candidates.set(record.channel, record);
  }

  const latestNeighbors = new Map();
  for (const item of wifiRows(survey)) {
    const bssid = typeof item.bssid === "string" ? item.bssid.trim().toLowerCase() : "";
    const channel = Number(item.channel);
    const rssi = Number(item.rssi);
    const collectedAt = dateMillis(item.collectedAt);
    if (!bssid || !Number.isInteger(channel) || !band(channel) || !validRssi(rssi) || collectedAt === null ||
        collectedAt > currentTime || collectedAt < currentTime - WIFI_CHANNEL_OBSERVATION_MS) continue;
    const existing = latestNeighbors.get(bssid);
    if (!existing || collectedAt > existing.collectedAt) {
      latestNeighbors.set(bssid, { channel, bandwidth: item.bandwidth, rssi, collectedAt });
    }
  }

  return [...latestByRadio.values()].sort((a, b) => a.radioIndex - b.radioIndex).map(current => {
    const currentBand = band(current.channel);
    const candidates = [...(candidatesByRadio.get(current.radioIndex)?.values() || [])]
      .filter(item => band(item.channel) === currentBand)
      .sort((a, b) => a.channel - b.channel);
    const neighbors = [...latestNeighbors.values()].filter(item => band(item.channel) === currentBand);
    const base = {
      radioIndex: current.radioIndex,
      band: currentBand,
      currentChannel: current.channel,
      suggestedChannel: null,
      candidatesCompared: candidates.length,
      neighborsConsidered: neighbors.length
    };

    if (current.seenAt < currentTime - WIFI_CHANNEL_OBSERVATION_MS) return { ...base, status: "stale-radio" };
    if (!neighbors.length) return { ...base, status: "no-survey" };
    if (candidates.length < 2) return { ...base, status: "no-alternative" };

    const ranked = candidates.map(candidate => ({
      channel: candidate.channel,
      score: interference(candidate, neighbors)
    }));
    const bestScore = Math.min(...ranked.map(item => item.score));
    const tied = ranked.filter(item => Math.abs(item.score - bestScore) < 1e-9);
    const recommendation = tied.find(item => item.channel === current.channel) || tied[0];
    return {
      ...base,
      suggestedChannel: recommendation.channel,
      status: recommendation.channel === current.channel ? "current-best" : "recommended"
    };
  });
}
