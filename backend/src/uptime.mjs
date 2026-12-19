export const uptimePaths = ["Device.DeviceInfo.", "InternetGatewayDevice.DeviceInfo.", ""]
  .flatMap(prefix => ["UpTime", "Uptime", "uptime", "UPTIME"].map(name => prefix + name));

export function uptimeSeconds(value) {
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (/^\d+$/.test(text)) return uptimeSeconds(Number(text));
  const parts = /^(?=\d)(?:(\d+)d\s*)?(?:(\d+)h\s*)?(?:(\d+)m\s*)?(?:(\d+)s)?$/i.exec(text);
  if (!parts) return null;
  const [, days = 0, hours = 0, minutes = 0, seconds = 0] = parts;
  return uptimeSeconds(days * 86400 + hours * 3600 + minutes * 60 + Number(seconds));
}

export function readUptime(values) {
  let raw = null;
  for (const { path, value } of values) {
    if (!/(?:^|\.)uptime$/i.test(path)) continue;
    raw ??= value;
    const seconds = uptimeSeconds(value);
    if (seconds !== null) return { uptime: value, uptimeMetric: { seconds, path } };
  }
  return { uptime: raw, uptimeMetric: null };
}

export function eligibleSerial(sn, duplicates, seen) {
  return typeof sn === "string" && sn.trim() !== "" && !duplicates.has(sn) && !seen.has(sn);
}

export function rebootDrop(previous, metric, observedAt, maxAgeMs) {
  if (!previous || previous.parameterPath !== metric.path) return null;
  const age = observedAt.getTime() - new Date(previous.sampledAt).getTime();
  if (!(age > 0 && age <= maxAgeMs)) return null;
  const before = uptimeSeconds(previous.uptimeSeconds);
  const drop = before - metric.seconds;
  return before !== null && drop >= 120 ? drop : null;
}

export function canSampleUptime(online, lastInformAt, observedAt, metric, maxAgeMs) {
  if (online === false || !lastInformAt || !metric?.path) return false;
  const age = observedAt.getTime() - lastInformAt.getTime();
  return age >= 0 && age <= maxAgeMs && Number.isSafeInteger(metric.seconds) && metric.seconds >= 0;
}
