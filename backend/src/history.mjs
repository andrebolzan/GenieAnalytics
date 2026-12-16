const INTERVAL_MS = Number(process.env.ANALYTICS_CPE_SAMPLE_INTERVAL_MS || 50 * 60 * 1000);
const RETENTION_DAYS = Number(process.env.ANALYTICS_CPE_SAMPLE_RETENTION_DAYS || 30);
let database;

export async function initHistoryStore(controlDatabase) {
  database = controlDatabase;
  await Promise.all([
    database.collection("cpeCpuSamples").createIndex({ deviceId: 1, collectedAt: 1 }),
    database.collection("cpeLocations").createIndex({ deviceId: 1 }, { unique: true })
  ]);
  return database;
}

export function historyAvailable() { return Boolean(database); }
export function cpuSampleIntervalMs() { return Number.isFinite(INTERVAL_MS) && INTERVAL_MS >= 60000 ? INTERVAL_MS : 50 * 60 * 1000; }
export function cpuSampleRetentionDays() { return Number.isFinite(RETENTION_DAYS) && RETENTION_DAYS >= 1 ? Math.min(RETENTION_DAYS, 3650) : 30; }

export async function recordCpuSample(deviceId, metric) {
  if (!database || !metric) return;
  await database.collection("cpeCpuSamples").insertOne({
    deviceId, value: metric.value, parameterPath: metric.path,
    parameterTimestamp: metric.timestamp ? new Date(metric.timestamp) : null, collectedAt: new Date()
  });
}

export async function getCpuSamples(deviceId, hours = 720) {
  if (!database) return null;
  const safeHours = Math.min(24 * 365, Math.max(1, Number.parseInt(String(hours), 10) || 720));
  return database.collection("cpeCpuSamples").find({
    deviceId, collectedAt: { $gte: new Date(Date.now() - safeHours * 3600000) }
  }, { projection: { _id: 0, value: 1, parameterPath: 1, parameterTimestamp: 1, collectedAt: 1 } })
    .sort({ collectedAt: 1 }).limit(20000).toArray();
}

export async function saveCpeLocation(deviceId, fields, username) {
  if (!database) throw new Error("Banco de controle não configurado.");
  await database.collection("cpeLocations").updateOne({ deviceId }, {
    $set: { ...fields, updatedBy: username, updatedAt: new Date() },
    $setOnInsert: { deviceId, createdAt: new Date() }
  }, { upsert: true });
}

export async function getCpeLocations() {
  if (!database) return null;
  return database.collection("cpeLocations").find({}, {
    projection: { _id: 0, deviceId: 1, cep: 1, street: 1, complement: 1, neighborhood: 1, city: 1, state: 1, latitude: 1, longitude: 1, updatedAt: 1 }
  }).sort({ city: 1, street: 1, deviceId: 1 }).toArray();
}

export async function purgeOldCpuSamples() {
  if (!database) return;
  await database.collection("cpeCpuSamples").deleteMany({ collectedAt: { $lt: new Date(Date.now() - cpuSampleRetentionDays() * 86400000) } });
}

export async function closeHistoryStore() { database = null; }
