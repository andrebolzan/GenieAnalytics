import postgres from "postgres";

const INTERVAL_MS = Number(process.env.ANALYTICS_CPE_SAMPLE_INTERVAL_MS || 50 * 60 * 1000);
const RETENTION_DAYS = Number(process.env.ANALYTICS_CPE_SAMPLE_RETENTION_DAYS || 30);
let sql;

export async function initHistoryStore() {
  const connectionString = process.env.ANALYTICS_HISTORY_URL;
  if (!connectionString) return null;
  sql = postgres(connectionString, {
    max: 8,
    idle_timeout: 30,
    connect_timeout: 10,
    connection: { application_name: "genieacs-analytics" }
  });
  await sql`SELECT 1`;
  await sql`
    CREATE TABLE IF NOT EXISTS cpe_cpu_samples (
      id BIGSERIAL PRIMARY KEY,
      device_id TEXT NOT NULL,
      value DOUBLE PRECISION NOT NULL CHECK (value >= 0 AND value <= 100),
      parameter_path TEXT NOT NULL,
      parameter_timestamp TIMESTAMPTZ,
      collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_cpu_samples_device_time_idx ON cpe_cpu_samples (device_id, collected_at DESC)`;
  await sql`
    CREATE TABLE IF NOT EXISTS cpe_locations (
      device_id TEXT PRIMARY KEY,
      cep TEXT NOT NULL,
      street TEXT NOT NULL DEFAULT '',
      complement TEXT NOT NULL DEFAULT '',
      neighborhood TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state CHAR(2) NOT NULL DEFAULT '',
      latitude DOUBLE PRECISION NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
      longitude DOUBLE PRECISION NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
      updated_by TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS cpe_list_profiles (
      username TEXT PRIMARY KEY,
      preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  return sql;
}

export function historyAvailable() { return Boolean(sql); }
export async function pingHistoryStore() { if (!sql) throw new Error("PostgreSQL do Analytics não está configurado."); await sql`SELECT 1`; }
export function cpuSampleIntervalMs() { return Number.isFinite(INTERVAL_MS) && INTERVAL_MS >= 60000 ? INTERVAL_MS : 50 * 60 * 1000; }
export function cpuSampleRetentionDays() { return Number.isFinite(RETENTION_DAYS) && RETENTION_DAYS >= 1 ? Math.min(RETENTION_DAYS, 3650) : 30; }

export async function recordCpuSample(deviceId, metric) {
  if (!sql || !metric) return;
  await sql`
    INSERT INTO cpe_cpu_samples (device_id,value,parameter_path,parameter_timestamp,collected_at)
    VALUES (${deviceId},${metric.value},${metric.path},${metric.timestamp},NOW())`;
}

export async function getCpuSamples(deviceId, hours = 720) {
  if (!sql) return null;
  const safeHours = Math.min(24 * 365, Math.max(1, Number.parseInt(String(hours), 10) || 720));
  return await sql`
    SELECT value, parameter_path AS "parameterPath", parameter_timestamp AS "parameterTimestamp", collected_at AS "collectedAt"
    FROM cpe_cpu_samples
    WHERE device_id=${deviceId} AND collected_at >= NOW() - (${safeHours} * INTERVAL '1 hour')
    ORDER BY collected_at ASC LIMIT 20000`;
}

export async function saveCpeLocation(deviceId, fields, username) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  await sql`
    INSERT INTO cpe_locations (device_id,cep,street,complement,neighborhood,city,state,latitude,longitude,updated_by,updated_at)
    VALUES (${deviceId},${fields.cep},${fields.street},${fields.complement},${fields.neighborhood},${fields.city},${fields.state},${fields.latitude},${fields.longitude},${username},NOW())
    ON CONFLICT (device_id) DO UPDATE SET cep=EXCLUDED.cep,street=EXCLUDED.street,complement=EXCLUDED.complement,
      neighborhood=EXCLUDED.neighborhood,city=EXCLUDED.city,state=EXCLUDED.state,latitude=EXCLUDED.latitude,
      longitude=EXCLUDED.longitude,updated_by=EXCLUDED.updated_by,updated_at=NOW()`;
}

export async function getCpeLocations() {
  if (!sql) return null;
  return await sql`
    SELECT device_id AS "deviceId",cep,street,complement,neighborhood,city,state,latitude,longitude,updated_at AS "updatedAt"
    FROM cpe_locations ORDER BY city,street,device_id`;
}

export async function getCpeListProfile(username) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const rows = await sql`SELECT preferences FROM cpe_list_profiles WHERE username=${username}`;
  return rows[0]?.preferences || null;
}

export async function saveCpeListProfile(username, preferences) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  await sql`
    INSERT INTO cpe_list_profiles (username,preferences,updated_at)
    VALUES (${username},${sql.json(preferences)},NOW())
    ON CONFLICT (username) DO UPDATE SET preferences=EXCLUDED.preferences,updated_at=NOW()`;
}

export async function purgeOldCpuSamples() {
  if (!sql) return;
  await sql`DELETE FROM cpe_cpu_samples WHERE collected_at < NOW() - (${cpuSampleRetentionDays()} * INTERVAL '1 day')`;
}

export async function closeHistoryStore() {
  if (sql) await sql.end({ timeout: 5 });
  sql = null;
}
