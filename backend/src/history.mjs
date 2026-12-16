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
  await sql`ALTER TABLE cpe_cpu_samples ADD COLUMN IF NOT EXISTS legacy_mongo_id TEXT`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS cpe_cpu_samples_legacy_mongo_id_idx ON cpe_cpu_samples (legacy_mongo_id) WHERE legacy_mongo_id IS NOT NULL`;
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
  await sql`CREATE TABLE IF NOT EXISTS app_users (username TEXT PRIMARY KEY,salt TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK (role IN ('admin','viewer')),active BOOLEAN NOT NULL DEFAULT TRUE,must_change_password BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),created_by TEXT,updated_at TIMESTAMPTZ,updated_by TEXT,password_changed_at TIMESTAMPTZ)`;
  await sql`CREATE TABLE IF NOT EXISTS app_settings (setting_key TEXT PRIMARY KEY,value JSONB NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_by TEXT)`;
  await sql`CREATE TABLE IF NOT EXISTS mongo_connections (id TEXT PRIMARY KEY,name TEXT NOT NULL,database_name TEXT NOT NULL,uri_encrypted JSONB NOT NULL,source TEXT NOT NULL DEFAULT 'saved',env_key TEXT UNIQUE,active BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ,updated_by TEXT)`;
  await sql`CREATE TABLE IF NOT EXISTS app_migrations (migration_key TEXT PRIMARY KEY,applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),details JSONB NOT NULL DEFAULT '{}'::jsonb)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_current_state (sn TEXT PRIMARY KEY,genieacs_id TEXT NOT NULL,manufacturer TEXT,model TEXT,firmware TEXT,hardware TEXT,mac TEXT,login_value TEXT,login_path TEXT,wan_ip TEXT,last_inform TIMESTAMPTZ,online BOOLEAN,in_inventory BOOLEAN NOT NULL DEFAULT TRUE,current_fields JSONB NOT NULL,observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`ALTER TABLE cpe_current_state ADD COLUMN IF NOT EXISTS in_inventory BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS cpe_current_state_genieacs_id_idx ON cpe_current_state (genieacs_id)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_snapshots (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),fields JSONB NOT NULL)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_snapshots_sn_time_idx ON cpe_snapshots (sn,captured_at DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_changes (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),field_path TEXT NOT NULL,category TEXT NOT NULL,old_value JSONB,new_value JSONB)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_changes_sn_time_idx ON cpe_changes (sn,changed_at DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_lifecycle_events (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,event_type TEXT NOT NULL,occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),details JSONB NOT NULL DEFAULT '{}'::jsonb)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_lifecycle_sn_time_idx ON cpe_lifecycle_events (sn,occurred_at DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_login_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,login_type TEXT NOT NULL,login_value TEXT NOT NULL,source_path TEXT NOT NULL,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(sn,login_type,login_value))`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_login_history_sn_time_idx ON cpe_login_history (sn,last_seen DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_identity_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,identity_type TEXT NOT NULL,identity_value TEXT NOT NULL,source_path TEXT NOT NULL,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(sn,identity_type,identity_value))`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_neighbors (sn TEXT NOT NULL,source TEXT NOT NULL,neighbor_mac TEXT NOT NULL,ip_address TEXT,hostname TEXT,interface_type TEXT,last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(sn,source,neighbor_mac))`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_neighbors_sn_time_idx ON cpe_neighbors (sn,last_seen DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_wifi_clients (sn TEXT NOT NULL,access_point TEXT NOT NULL,client_mac TEXT NOT NULL,ip_address TEXT,rssi INTEGER,downlink_rate BIGINT,uplink_rate BIGINT,last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(sn,access_point,client_mac))`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_wifi_clients_sn_time_idx ON cpe_wifi_clients (sn,last_seen DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS app_acl (username TEXT NOT NULL,resource TEXT NOT NULL,can_read BOOLEAN NOT NULL DEFAULT FALSE,can_write BOOLEAN NOT NULL DEFAULT FALSE,updated_by TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(username,resource))`;
  return sql;
}

export function postgresClient() { if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado."); return sql; }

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
    SELECT device_id AS sn,cep,street,complement,neighborhood,city,state,latitude,longitude,updated_at AS "updatedAt"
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

const forbiddenSnapshotPath = /password|passwd|secret|private.?key|passphrase|credential|token|authkey|community/i;
const changeCategory = path => path.startsWith("DNS.") ? "dns" : path.startsWith("WiFi.") ? "wifi" : path.startsWith("Hosts.") || path.startsWith("Neighbor.") ? "neighbor" : path.startsWith("Identity.") ? "identity" : path.startsWith("WAN.") || path.startsWith("IP.") ? "network" : "device";

export function sanitizeSnapshotFields(fields) {
  return Object.fromEntries(Object.entries(fields || {}).filter(([path, value]) =>
    !forbiddenSnapshotPath.test(path) && ["string", "number", "boolean"].includes(typeof value) &&
    Number.isFinite(typeof value === "number" ? value : 0)
  ));
}

export async function captureCpeSnapshot({ sn, genieacsId, manufacturer, model, firmware, hardware, mac, login, wanIp, lastInform, online, fields, wifiClients = [], neighbors = [] }) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const safeFields = sanitizeSnapshotFields(fields);
  const observedAt = new Date();
  const lastInformAt = lastInform && !Number.isNaN(new Date(lastInform).getTime()) ? new Date(lastInform) : null;
  await sql.begin(async tx => {
    const previousRows = await tx`SELECT current_fields,login_value,mac,online,in_inventory FROM cpe_current_state WHERE sn=${sn} FOR UPDATE`;
    const previous = previousRows[0] || null;
    await tx`INSERT INTO cpe_snapshots (sn,captured_at,fields) VALUES (${sn},${observedAt},${tx.json(safeFields)})`;
    if (!previous) {
      await tx`INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at,details) VALUES (${sn},'first_seen',${observedAt},${tx.json({ genieacsId })})`;
    } else {
      const before = previous.current_fields || {};
      const paths = new Set([...Object.keys(before), ...Object.keys(safeFields)]);
      for (const path of paths) {
        if (forbiddenSnapshotPath.test(path)) continue;
        const oldValue = Object.hasOwn(before, path) ? before[path] : null;
        const newValue = Object.hasOwn(safeFields, path) ? safeFields[path] : null;
        if (JSON.stringify(oldValue) === JSON.stringify(newValue)) continue;
        await tx`INSERT INTO cpe_changes (sn,changed_at,field_path,category,old_value,new_value)
          VALUES (${sn},${observedAt},${path},${changeCategory(path)},${oldValue === null ? null : tx.json(oldValue)},${newValue === null ? null : tx.json(newValue)})`;
        if (path === "Identity.MAC") await tx`INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at,details) VALUES (${sn},'mac_changed',${observedAt},${tx.json({ from: oldValue, to: newValue })})`;
        if (path === "Identity.Firmware") await tx`INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at,details) VALUES (${sn},'firmware_changed',${observedAt},${tx.json({ from: oldValue, to: newValue })})`;
      }
      if (previous.login_value && login?.value && previous.login_value !== login.value) {
        await tx`INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at,details) VALUES (${sn},'login_changed',${observedAt},${tx.json({ from: previous.login_value, to: login.value })})`;
      }
      if (previous.online === true && online === false) await tx`INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at) VALUES (${sn},'went_offline',${observedAt})`;
      if ((previous.online === false && online === true) || previous.in_inventory === false) await tx`INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at,details) VALUES (${sn},'returned',${observedAt},${tx.json({ source: previous.in_inventory === false ? "inventory" : "inform" })})`;
    }
    await tx`INSERT INTO cpe_current_state (sn,genieacs_id,manufacturer,model,firmware,hardware,mac,login_value,login_path,wan_ip,last_inform,online,in_inventory,current_fields,observed_at)
      VALUES (${sn},${genieacsId},${manufacturer || null},${model || null},${firmware || null},${hardware || null},${mac || null},${login?.value || null},${login?.path || null},${wanIp || null},${lastInformAt},${online},TRUE,${tx.json(safeFields)},${observedAt})
      ON CONFLICT (sn) DO UPDATE SET genieacs_id=EXCLUDED.genieacs_id,manufacturer=EXCLUDED.manufacturer,model=EXCLUDED.model,firmware=EXCLUDED.firmware,hardware=EXCLUDED.hardware,mac=EXCLUDED.mac,login_value=EXCLUDED.login_value,login_path=EXCLUDED.login_path,wan_ip=EXCLUDED.wan_ip,last_inform=EXCLUDED.last_inform,online=EXCLUDED.online,in_inventory=TRUE,current_fields=EXCLUDED.current_fields,observed_at=EXCLUDED.observed_at`;
    if (login?.value) await tx`INSERT INTO cpe_login_history (sn,login_type,login_value,source_path,first_seen,last_seen)
      VALUES (${sn},${login.type || "unknown"},${login.value},${login.path},${observedAt},${observedAt})
      ON CONFLICT (sn,login_type,login_value) DO UPDATE SET source_path=EXCLUDED.source_path,last_seen=EXCLUDED.last_seen`;
    if (mac) await tx`INSERT INTO cpe_identity_history (sn,identity_type,identity_value,source_path,first_seen,last_seen)
      VALUES (${sn},'mac',${mac},'Identity.MAC',${observedAt},${observedAt})
      ON CONFLICT (sn,identity_type,identity_value) DO UPDATE SET last_seen=EXCLUDED.last_seen`;
    for (const item of wifiClients) {
      if (!item.mac) continue;
      await tx`INSERT INTO cpe_wifi_clients (sn,access_point,client_mac,ip_address,rssi,downlink_rate,uplink_rate,last_seen)
        VALUES (${sn},${item.accessPoint || "desconhecido"},${item.mac},${item.ip || null},${Number.isFinite(item.rssi) ? item.rssi : null},${Number.isFinite(item.downlinkRate) ? item.downlinkRate : null},${Number.isFinite(item.uplinkRate) ? item.uplinkRate : null},${observedAt})
        ON CONFLICT (sn,access_point,client_mac) DO UPDATE SET ip_address=EXCLUDED.ip_address,rssi=EXCLUDED.rssi,downlink_rate=EXCLUDED.downlink_rate,uplink_rate=EXCLUDED.uplink_rate,last_seen=EXCLUDED.last_seen`;
    }
    for (const item of neighbors) {
      if (!item.mac) continue;
      await tx`INSERT INTO cpe_neighbors (sn,source,neighbor_mac,ip_address,hostname,interface_type,last_seen)
        VALUES (${sn},${item.source},${item.mac},${item.ip || null},${item.hostname || null},${item.interfaceType || null},${observedAt})
        ON CONFLICT (sn,source,neighbor_mac) DO UPDATE SET ip_address=EXCLUDED.ip_address,hostname=EXCLUDED.hostname,interface_type=EXCLUDED.interface_type,last_seen=EXCLUDED.last_seen`;
    }
  });
}

export async function markCpesMissingFromInventory(seenSns, duplicateSns) {
  if (!sql) return 0;
  const seen = seenSns.size ? sql.array([...seenSns], "text") : sql`ARRAY[]::text[]`;
  const duplicates = duplicateSns.size ? sql.array([...duplicateSns], "text") : sql`ARRAY[]::text[]`;
  const rows = await sql`WITH missing AS (
      UPDATE cpe_current_state SET online=FALSE,in_inventory=FALSE,observed_at=NOW()
      WHERE in_inventory=TRUE AND NOT (sn=ANY(${seen})) AND NOT (sn=ANY(${duplicates})) RETURNING sn
    )
    INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at,details)
    SELECT sn,'missing_from_inventory',NOW(),${sql.json({ source: "complete_genieacs_inventory_scan" })} FROM missing
    RETURNING sn`;
  return rows.length;
}

export async function getCpeCurrentState(sn) {
  if (!sql) return null;
  const rows = await sql`SELECT sn,genieacs_id AS "genieacsId",manufacturer,model,firmware,hardware,mac,login_value AS "loginValue",login_path AS "loginPath",wan_ip AS "wanIp",last_inform AS "lastInform",online,current_fields AS fields,observed_at AS "observedAt" FROM cpe_current_state WHERE sn=${sn}`;
  return rows[0] || null;
}

export async function getCpeChanges(sn, limit = 500) {
  const safeLimit = Math.min(2000, Math.max(1, Number(limit) || 500));
  return sql`SELECT field_path AS "fieldPath",category,old_value AS "oldValue",new_value AS "newValue",changed_at AS "changedAt" FROM cpe_changes WHERE sn=${sn} ORDER BY changed_at DESC LIMIT ${safeLimit}`;
}

export async function compareCpeSnapshot(sn, currentFields) {
  const safeFields = sanitizeSnapshotFields(currentFields);
  const latest = await sql`SELECT fields,captured_at AS "capturedAt" FROM cpe_snapshots WHERE sn=${sn} ORDER BY captured_at DESC LIMIT 1`;
  const before = latest[0]?.fields || {};
  const paths = new Set([...Object.keys(before), ...Object.keys(safeFields)]);
  const changes = [];
  for (const path of paths) {
    if (forbiddenSnapshotPath.test(path)) continue;
    const oldValue = Object.hasOwn(before, path) ? before[path] : null;
    const newValue = Object.hasOwn(safeFields, path) ? safeFields[path] : null;
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) changes.push({ fieldPath: path, category: changeCategory(path), oldValue, newValue });
  }
  return { snapshotAt: latest[0]?.capturedAt || null, changes };
}

export async function getCpeLifecycle(sn, limit = 200) {
  const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 200));
  return sql`SELECT event_type AS "eventType",occurred_at AS "occurredAt",details FROM cpe_lifecycle_events WHERE sn=${sn} ORDER BY occurred_at DESC LIMIT ${safeLimit}`;
}

export async function getCpeLoginHistory(sn) {
  return sql`SELECT login_type AS "loginType",login_value AS "loginValue",source_path AS "sourcePath",first_seen AS "firstSeen",last_seen AS "lastSeen" FROM cpe_login_history WHERE sn=${sn} ORDER BY last_seen DESC`;
}

export async function getCpeNeighbors(sn) {
  return sql`SELECT source,neighbor_mac AS mac,ip_address AS ip,hostname,interface_type AS "interfaceType",last_seen AS "lastSeen" FROM cpe_neighbors WHERE sn=${sn} ORDER BY source,hostname,ip_address`;
}

export async function getCpeWifiClients(sn) {
  return sql`SELECT access_point AS "accessPoint",client_mac AS mac,ip_address AS ip,rssi,downlink_rate AS "downlinkRate",uplink_rate AS "uplinkRate",last_seen AS "lastSeen" FROM cpe_wifi_clients WHERE sn=${sn} ORDER BY access_point,client_mac`;
}

export async function getCpeSnapshots(sn, limit = 200) {
  const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 200));
  return sql`SELECT captured_at AS "capturedAt",fields FROM cpe_snapshots WHERE sn=${sn} ORDER BY captured_at DESC LIMIT ${safeLimit}`;
}

export async function purgeOldCpuSamples() {
  if (!sql) return;
  await sql`DELETE FROM cpe_cpu_samples WHERE collected_at < NOW() - (${cpuSampleRetentionDays()} * INTERVAL '1 day')`;
}

export async function closeHistoryStore() {
  if (sql) await sql.end({ timeout: 5 });
  sql = null;
}
