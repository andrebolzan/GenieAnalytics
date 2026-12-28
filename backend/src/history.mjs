import { reportedReason } from "./telemetry.mjs";
import { hasSimulation, simulationCpu, simulationTraffic } from "./dev-simulation.mjs";
import { canSampleUptime, rebootDrop } from "./uptime.mjs";
import { trafficRates } from "./traffic.mjs";
import { validRssi, wifiRows } from "./wifi-score.mjs";
import postgres from "postgres";
import { sanitizeMongoValue } from "./mongo-sanitize.mjs";
import { transitionLogin } from "./login-lifecycle.mjs";

const INTERVAL_MS = Number(process.env.ANALYTICS_CPE_SAMPLE_INTERVAL_MS || 50 * 60 * 1000);
const RETENTION_DAYS = Number(process.env.ANALYTICS_CPE_SAMPLE_RETENTION_DAYS || 30);
export const dnsRetentionDays = 90;
const DIFF_RETENTION_DAYS = Number(process.env.ANALYTICS_CPE_DIFF_RETENTION_DAYS || 7);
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
      latitude DOUBLE PRECISION CHECK (latitude >= -90 AND latitude <= 90),
      longitude DOUBLE PRECISION CHECK (longitude >= -180 AND longitude <= 180),
      updated_by TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`ALTER TABLE cpe_locations ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'legacy'`;
  await sql`ALTER TABLE cpe_locations ADD COLUMN IF NOT EXISTS import_login TEXT`;
  await sql`ALTER TABLE cpe_locations ADD COLUMN IF NOT EXISTS estimated BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE cpe_locations ALTER COLUMN latitude DROP NOT NULL, ALTER COLUMN longitude DROP NOT NULL`;
  await sql`DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='cpe_locations'::regclass AND conname='location_pair') THEN
      ALTER TABLE cpe_locations ADD CONSTRAINT location_pair CHECK ((latitude IS NULL) = (longitude IS NULL));
    END IF;
  END $$`;
  await sql`
    CREATE TABLE IF NOT EXISTS cpe_list_profiles (
      username TEXT PRIMARY KEY,
      preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_traffic_samples (
    sn TEXT NOT NULL, sampled_at TIMESTAMPTZ NOT NULL, network TEXT NOT NULL,
    source TEXT NOT NULL, direction TEXT NOT NULL, bytes NUMERIC(20,0) NOT NULL, uptime BIGINT,
    PRIMARY KEY(sn, sampled_at, network, source, direction))`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_traffic_age ON cpe_traffic_samples(sampled_at)`;
  await sql`CREATE TABLE IF NOT EXISTS app_users (username TEXT PRIMARY KEY,salt TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK (role IN ('admin','viewer')),active BOOLEAN NOT NULL DEFAULT TRUE,must_change_password BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),created_by TEXT,updated_at TIMESTAMPTZ,updated_by TEXT,password_changed_at TIMESTAMPTZ)`;
  await sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS device_profile TEXT NOT NULL DEFAULT 'atendimento' CHECK (device_profile IN ('atendimento','redes','gerencia'))`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_archives (sn TEXT PRIMARY KEY,archived_by TEXT NOT NULL,archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),inventory JSONB NOT NULL,views JSONB NOT NULL)`;
  await sql`CREATE TABLE IF NOT EXISTS app_settings (setting_key TEXT PRIMARY KEY,value JSONB NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_by TEXT)`;
  await sql`CREATE TABLE IF NOT EXISTS mongo_connections (id TEXT PRIMARY KEY,name TEXT NOT NULL,database_name TEXT NOT NULL,uri_encrypted JSONB NOT NULL,source TEXT NOT NULL DEFAULT 'saved',env_key TEXT UNIQUE,active BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ,updated_by TEXT)`;
  await sql`CREATE TABLE IF NOT EXISTS app_migrations (migration_key TEXT PRIMARY KEY,applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),details JSONB NOT NULL DEFAULT '{}'::jsonb)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_current_state (sn TEXT PRIMARY KEY,genieacs_id TEXT NOT NULL,manufacturer TEXT,model TEXT,firmware TEXT,hardware TEXT,mac TEXT,login_value TEXT,login_path TEXT,wan_ip TEXT,last_inform TIMESTAMPTZ,online BOOLEAN,in_inventory BOOLEAN NOT NULL DEFAULT TRUE,current_fields JSONB NOT NULL,observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`ALTER TABLE cpe_current_state ADD COLUMN IF NOT EXISTS in_inventory BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS cpe_current_state_genieacs_id_idx ON cpe_current_state (genieacs_id)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_snapshots (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),fields JSONB NOT NULL)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_snapshots_sn_time_idx ON cpe_snapshots (sn,captured_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_snapshots_time_idx ON cpe_snapshots (captured_at)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_changes (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),field_path TEXT NOT NULL,category TEXT NOT NULL,old_value JSONB,new_value JSONB)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_changes_sn_time_idx ON cpe_changes (sn,changed_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_changes_time_idx ON cpe_changes (changed_at)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_lifecycle_events (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,event_type TEXT NOT NULL,occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),details JSONB NOT NULL DEFAULT '{}'::jsonb)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_lifecycle_sn_time_idx ON cpe_lifecycle_events (sn,occurred_at DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_uptime_state (sn TEXT PRIMARY KEY,uptime_seconds BIGINT NOT NULL CHECK (uptime_seconds >= 0),parameter_path TEXT NOT NULL,sampled_at TIMESTAMPTZ NOT NULL)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_reboot_events (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,detected_at TIMESTAMPTZ NOT NULL,previous_uptime_seconds BIGINT NOT NULL,uptime_seconds BIGINT NOT NULL,dropped_seconds BIGINT NOT NULL,parameter_path TEXT NOT NULL)`;
  await sql`ALTER TABLE cpe_reboot_events ADD COLUMN IF NOT EXISTS reported_reason TEXT`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_reboot_events_sn_time_idx ON cpe_reboot_events (sn,detected_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_reboot_events_time_idx ON cpe_reboot_events (detected_at DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_login_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,login_type TEXT NOT NULL,login_value TEXT NOT NULL,source_path TEXT NOT NULL,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(sn,login_type,login_value))`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_login_history_sn_time_idx ON cpe_login_history (sn,last_seen DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_identity_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,identity_type TEXT NOT NULL,identity_value TEXT NOT NULL,source_path TEXT NOT NULL,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(sn,identity_type,identity_value))`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_neighbors (sn TEXT NOT NULL,source TEXT NOT NULL,neighbor_mac TEXT NOT NULL,ip_address TEXT,hostname TEXT,interface_type TEXT,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(sn,source,neighbor_mac))`;
  await sql`ALTER TABLE cpe_neighbors ADD COLUMN IF NOT EXISTS first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_neighbors_sn_time_idx ON cpe_neighbors (sn,last_seen DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_wifi_clients (sn TEXT NOT NULL,access_point TEXT NOT NULL,client_mac TEXT NOT NULL,ip_address TEXT,rssi INTEGER,downlink_rate BIGINT,uplink_rate BIGINT,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(sn,access_point,client_mac))`;
  await sql`ALTER TABLE cpe_wifi_clients ADD COLUMN IF NOT EXISTS first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_wifi_clients_sn_time_idx ON cpe_wifi_clients (sn,last_seen DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_wifi_clients_last_seen_idx ON cpe_wifi_clients (last_seen DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_wifi_channel_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,radio_index INTEGER NOT NULL,channel INTEGER NOT NULL,bandwidth INTEGER,is_auto BOOLEAN,is_dfs BOOLEAN,changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`ALTER TABLE cpe_wifi_channel_history ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_wifi_channel_history_sn_idx ON cpe_wifi_channel_history (sn,changed_at DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS cpe_wifi_site_survey_samples (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,ssid TEXT,bssid TEXT NOT NULL,channel INTEGER NOT NULL,bandwidth INTEGER,rssi INTEGER NOT NULL,collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`CREATE INDEX IF NOT EXISTS cpe_wifi_site_survey_sn_time_idx ON cpe_wifi_site_survey_samples (sn,collected_at DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS app_acl (username TEXT NOT NULL,resource TEXT NOT NULL,can_read BOOLEAN NOT NULL DEFAULT FALSE,can_write BOOLEAN NOT NULL DEFAULT FALSE,updated_by TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(username,resource))`;
  await sql`CREATE TABLE IF NOT EXISTS saved_reports (id TEXT PRIMARY KEY,username TEXT NOT NULL REFERENCES app_users(username) ON DELETE CASCADE,name TEXT NOT NULL,definition JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(username,name))`;
  await sanitizeLegacyConfigurationHistory();
  return sql;
}

export function postgresClient() { if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado."); return sql; }

export function historyAvailable() { return Boolean(sql); }
export async function pingHistoryStore() { if (!sql) throw new Error("PostgreSQL do Analytics não está configurado."); await sql`SELECT 1`; }
export function cpuSampleIntervalMs() { return Number.isFinite(INTERVAL_MS) && INTERVAL_MS >= 60000 ? INTERVAL_MS : 50 * 60 * 1000; }
export function cpuSampleRetentionDays() { return Number.isFinite(RETENTION_DAYS) && RETENTION_DAYS >= 1 ? Math.min(RETENTION_DAYS, 3650) : 30; }
export function cpeDiffRetentionDays() { return Number.isFinite(DIFF_RETENTION_DAYS) && DIFF_RETENTION_DAYS >= 1 ? Math.min(DIFF_RETENTION_DAYS, 90) : 7; }

export async function recordCpuSample(deviceId, metric) {
  if (!sql || !metric) return;
  const cleanDeviceId = sanitizeMongoValue(deviceId);
  const cleanMetric = sanitizeMongoValue(metric);
  await sql`
    INSERT INTO cpe_cpu_samples (device_id,value,parameter_path,parameter_timestamp,collected_at)
    VALUES (${cleanDeviceId},${cleanMetric.value},${cleanMetric.path},${cleanMetric.timestamp},NOW())`;
}

export async function getCpuSamples(deviceId, hours = 720) {
  if (!sql) return null;
  const safeHours = Math.min(24 * 365, Math.max(1, Number.parseInt(String(hours), 10) || 720));
  if (await hasSimulation(sql)) return simulationCpu(sql, deviceId, safeHours);
  return await sql`
    SELECT value, parameter_path AS "parameterPath", parameter_timestamp AS "parameterTimestamp", collected_at AS "collectedAt"
    FROM cpe_cpu_samples
    WHERE device_id=${deviceId} AND collected_at >= NOW() - (${safeHours} * INTERVAL '1 hour')
    ORDER BY collected_at ASC LIMIT 20000`;
}

export async function saveCpeLocation(deviceId, fields, username) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  await sql`
    INSERT INTO cpe_locations (source,device_id,cep,street,complement,neighborhood,city,state,latitude,longitude,updated_by,updated_at)
    VALUES ('manual',${deviceId},${fields.cep},${fields.street},${fields.complement},${fields.neighborhood},${fields.city},${fields.state},${fields.latitude},${fields.longitude},${username},NOW())
    ON CONFLICT (device_id) DO UPDATE SET source='manual',estimated=FALSE,cep=EXCLUDED.cep,street=EXCLUDED.street,complement=EXCLUDED.complement,
      neighborhood=EXCLUDED.neighborhood,city=EXCLUDED.city,state=EXCLUDED.state,latitude=EXCLUDED.latitude,
      longitude=EXCLUDED.longitude,updated_by=EXCLUDED.updated_by,updated_at=NOW()`;
}

export async function getCpeLocations() {
  if (!sql) return null;
  return await sql`
    SELECT device_id AS sn,source,import_login AS "importLogin",estimated,updated_at::text AS revision,cep,street,complement,neighborhood,city,state,latitude,longitude,updated_at AS "updatedAt"
    FROM cpe_locations ORDER BY city,street,device_id`;
}

export async function getCpeLocationsForSerials(serials) {
  if (!sql || !Array.isArray(serials) || !serials.length) return [];
  const uniqueSerials = [...new Set(serials.filter(value => typeof value === "string" && value.trim()))];
  if (!uniqueSerials.length) return [];
  const selected = sql.array(uniqueSerials);
  return await sql`
    SELECT device_id AS sn,source,import_login AS "importLogin",estimated,updated_at::text AS revision,
      cep,street,complement,neighborhood,city,state,latitude,longitude,updated_at AS "updatedAt"
    FROM cpe_locations WHERE device_id=ANY(${selected})`;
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

export async function listSavedReports(username) {
  return sql`SELECT id,name,definition,created_at AS "createdAt",updated_at AS "updatedAt" FROM saved_reports WHERE username=${username} ORDER BY name`;
}

export async function saveReport({ id, username, name, definition }) {
  const rows = await sql`INSERT INTO saved_reports (id,username,name,definition) VALUES (${id},${username},${name},${sql.json(definition)})
    ON CONFLICT (username,name) DO UPDATE SET definition=EXCLUDED.definition,updated_at=NOW() RETURNING id,name,definition,updated_at AS "updatedAt"`;
  return rows[0];
}

export async function deleteSavedReport(id, username) {
  const rows = await sql`DELETE FROM saved_reports WHERE id=${id} AND username=${username} RETURNING id`;
  return rows.length > 0;
}

const forbiddenSnapshotPath = /password|passwd|secret|private.?key|(?:pre.?shared|wpa|wep|psk).?key|(?:^|[._])key(?:[._]|$)|passphrase|credential|token|authkey|community/i;
const rejectedHistoryPathSql = "password|passwd|secret|private.?key|pre.?shared.?key|wpa.?key|wep.?key|psk.?key|(^|\\.|_)(key|psk|wep)(\\.|_|$)|passphrase|credential|token|authkey|community|(^|\\.)(logs?|events?|transfercomplete|import|export|download|upload|diagnostic|testresult|[^.]*ssid[^.]*|[^.]*bssid[^.]*|associateddevice|hosts?|client|neighboringwifi|result|[^.]*status|[^.]*state)(\\.|$)|\\.(status|state|uptime|lastinform|timestamp|lastchange|signalstrength|x_rssi|cpuusage|cpuload|processorload|memoryusage|bytes|packets|errors|discards|retransmissions|counter|lease|active)$";
// Keep the configuration timeline small and safe. DNS is intentionally included
// per AGENTS.md; identifiers and connection settings are useful for lifecycle analysis.
const volatileSnapshotSegment = /^(?:logs?|events?|transfercomplete|import|export|download|upload|diagnostic|testresult|.*ssid.*|.*bssid.*|associateddevice|hosts?|client|neighboringwifi|result|.*(?:status|state))$/i;
const volatileSnapshotLeaf = /(?:status|state|uptime|lastinform|timestamp|lastchange|signalstrength|x_rssi|cpuusage|cpuload|processorload|memoryusage|bytes|packets|errors|discards|retransmissions|counter|lease|active)$/i;
function isSnapshotPathAllowed(path) {
  if (typeof path !== "string" || forbiddenSnapshotPath.test(path)) return false;
  // "Client" costuma indicar dados voláteis, exceto nesta folha TR-181.
  if (/^DNS\.Device\.DNS\.Client\.Server\.\d+\.DNSServer$/i.test(path)) return true;
  const segments = path.split(".");
  return !segments.some(segment => volatileSnapshotSegment.test(segment)) && !volatileSnapshotLeaf.test(segments.at(-1) || "");
}
const changeCategory = path => path.startsWith("DNS.") ? "dns" : path.startsWith("WiFi.") ? "wifi" : path.startsWith("Hosts.") || path.startsWith("Neighbor.") ? "neighbor" : path.startsWith("Identity.") ? "identity" : path.startsWith("WAN.") || path.startsWith("IP.") ? "network" : "device";

export function sanitizeSnapshotFields(fields) {
  const sanitized = sanitizeMongoValue(fields || {});
  return Object.fromEntries(Object.entries(sanitized).filter(([path, value]) =>
    isSnapshotPathAllowed(path) && ["string", "number", "boolean"].includes(typeof value) &&
    Number.isFinite(typeof value === "number" ? value : 0)
  ));
}

async function sanitizeLegacyConfigurationHistory() {
  const migrationKey = "cpe-snapshot-safe-fields-v1";
  const dnsLeaf = String.raw`^DNS[.]Device[.]DNS[.]Client[.]Server[.][0-9]+[.]DNSServer$`;
  if ((await sql`SELECT 1 FROM app_migrations WHERE migration_key=${migrationKey}`).length) return;
  const [snapshotCount] = await sql`SELECT count(*)::int AS count FROM cpe_snapshots s WHERE EXISTS (SELECT 1 FROM jsonb_object_keys(s.fields) AS keys(field_path) WHERE keys.field_path ~* ${rejectedHistoryPathSql} AND keys.field_path !~* ${dnsLeaf})`;
  const [currentStateCount] = await sql`SELECT count(*)::int AS count FROM cpe_current_state s WHERE EXISTS (SELECT 1 FROM jsonb_object_keys(s.current_fields) AS keys(field_path) WHERE keys.field_path ~* ${rejectedHistoryPathSql} AND keys.field_path !~* ${dnsLeaf})`;
  const [changeCount] = await sql`SELECT count(*)::int AS count FROM cpe_changes WHERE field_path ~* ${rejectedHistoryPathSql} AND field_path !~* ${dnsLeaf}`;
  await sql`UPDATE cpe_snapshots AS s SET fields=COALESCE((SELECT jsonb_object_agg(entry.key,entry.value) FROM jsonb_each(s.fields) AS entry(key,value) WHERE entry.key !~* ${rejectedHistoryPathSql} OR entry.key ~* ${dnsLeaf}),'{}'::jsonb) WHERE EXISTS (SELECT 1 FROM jsonb_object_keys(s.fields) AS keys(field_path) WHERE keys.field_path ~* ${rejectedHistoryPathSql} AND keys.field_path !~* ${dnsLeaf})`;
  await sql`UPDATE cpe_current_state AS s SET current_fields=COALESCE((SELECT jsonb_object_agg(entry.key,entry.value) FROM jsonb_each(s.current_fields) AS entry(key,value) WHERE entry.key !~* ${rejectedHistoryPathSql} OR entry.key ~* ${dnsLeaf}),'{}'::jsonb) WHERE EXISTS (SELECT 1 FROM jsonb_object_keys(s.current_fields) AS keys(field_path) WHERE keys.field_path ~* ${rejectedHistoryPathSql} AND keys.field_path !~* ${dnsLeaf})`;
  await sql`DELETE FROM cpe_changes WHERE field_path ~* ${rejectedHistoryPathSql} AND field_path !~* ${dnsLeaf}`;
  await sql`INSERT INTO app_migrations (migration_key,details) VALUES (${migrationKey},${sql.json({ sanitizedSnapshots: snapshotCount.count, sanitizedCurrentStates: currentStateCount.count, removedChanges: changeCount.count })}) ON CONFLICT (migration_key) DO NOTHING`;
}

export async function captureCpeSnapshot(input) {
  const { sn, genieacsId, manufacturer, model, firmware, hardware, mac, macPath, login, wanIp, lastInform, online, uptime = null, reasons = [], fields, wifiClients = [], neighbors = [], wifiChannels = [], wifiSiteSurvey = [] } = sanitizeMongoValue(input);
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const safeFields = sanitizeSnapshotFields(fields);
  const observedAt = new Date();
  const lastInformAt = lastInform && !Number.isNaN(new Date(lastInform).getTime()) ? new Date(lastInform) : null;
  await sql.begin(async tx => {
    const previousRows = await tx`SELECT current_fields,login_value,mac,online,in_inventory FROM cpe_current_state WHERE sn=${sn} FOR UPDATE`;
    const previous = previousRows[0] || null;
    const previousLogin = previous?.login_value || (await tx`SELECT login_value FROM cpe_login_history WHERE sn=${sn} ORDER BY last_seen DESC LIMIT 1`)[0]?.login_value || null;
    await tx`INSERT INTO cpe_snapshots (sn,captured_at,fields) VALUES (${sn},${observedAt},${tx.json(safeFields)})`;
    if (previous) {
      const before = previous.current_fields || {};
      const paths = new Set([...Object.keys(before), ...Object.keys(safeFields)]);
      for (const path of paths) {
        if (!isSnapshotPathAllowed(path)) continue;
        const oldValue = Object.hasOwn(before, path) ? before[path] : null;
        const newValue = Object.hasOwn(safeFields, path) ? safeFields[path] : null;
        if (JSON.stringify(oldValue) === JSON.stringify(newValue)) continue;
        await tx`INSERT INTO cpe_changes (sn,changed_at,field_path,category,old_value,new_value)
          VALUES (${sn},${observedAt},${path},${changeCategory(path)},${oldValue === null ? null : tx.json(oldValue)},${newValue === null ? null : tx.json(newValue)})`;
      }
      const loginChange = transitionLogin(previousLogin, login?.value).change;
      if (loginChange) {
        await tx`INSERT INTO cpe_lifecycle_events (sn,event_type,occurred_at,details) VALUES (${sn},'login_changed',${observedAt},${tx.json(loginChange)})`;
      }
    }
    const uptimeSeconds = uptime?.seconds;
    if (canSampleUptime(online, lastInformAt, observedAt, uptime, cpuSampleIntervalMs() * 2)) {
      const uptimeRows = await tx`SELECT uptime_seconds AS "uptimeSeconds",parameter_path AS "parameterPath",sampled_at AS "sampledAt" FROM cpe_uptime_state WHERE sn=${sn} FOR UPDATE`;
      const lastUptime = uptimeRows[0];
      const droppedSeconds = rebootDrop(lastUptime, uptime, observedAt, cpuSampleIntervalMs() * 3);
      if (droppedSeconds !== null) {
        await tx`INSERT INTO cpe_reboot_events (sn,detected_at,previous_uptime_seconds,uptime_seconds,dropped_seconds,parameter_path,reported_reason)
          VALUES (${sn},${observedAt},${Number(lastUptime.uptimeSeconds)},${uptimeSeconds},${droppedSeconds},${uptime.path},${reportedReason(reasons, lastUptime.sampledAt, observedAt)})`;
      }
      await tx`INSERT INTO cpe_uptime_state (sn,uptime_seconds,parameter_path,sampled_at)
        VALUES (${sn},${uptimeSeconds},${uptime.path},${observedAt})
        ON CONFLICT (sn) DO UPDATE SET uptime_seconds=EXCLUDED.uptime_seconds,parameter_path=EXCLUDED.parameter_path,sampled_at=EXCLUDED.sampled_at`;
    }
    await tx`INSERT INTO cpe_current_state (sn,genieacs_id,manufacturer,model,firmware,hardware,mac,login_value,login_path,wan_ip,last_inform,online,in_inventory,current_fields,observed_at)
      VALUES (${sn},${genieacsId},${manufacturer || null},${model || null},${firmware || null},${hardware || null},${mac || null},${login?.value || null},${login?.path || null},${wanIp || null},${lastInformAt},${online},TRUE,${tx.json(safeFields)},${observedAt})
      ON CONFLICT (sn) DO UPDATE SET genieacs_id=EXCLUDED.genieacs_id,manufacturer=EXCLUDED.manufacturer,model=EXCLUDED.model,firmware=EXCLUDED.firmware,hardware=EXCLUDED.hardware,mac=EXCLUDED.mac,login_value=COALESCE(EXCLUDED.login_value,cpe_current_state.login_value),login_path=COALESCE(EXCLUDED.login_path,cpe_current_state.login_path),wan_ip=EXCLUDED.wan_ip,last_inform=EXCLUDED.last_inform,online=EXCLUDED.online,in_inventory=TRUE,current_fields=EXCLUDED.current_fields,observed_at=CASE
        WHEN EXCLUDED.online IS FALSE AND cpe_current_state.online IS FALSE
          AND cpe_current_state.in_inventory AND EXCLUDED.last_inform IS NOT DISTINCT FROM cpe_current_state.last_inform
        THEN cpe_current_state.observed_at ELSE EXCLUDED.observed_at END`;
    if (login?.value) await tx`INSERT INTO cpe_login_history (sn,login_type,login_value,source_path,first_seen,last_seen)
      VALUES (${sn},${login.type || "unknown"},${login.value},${login.path},${observedAt},${observedAt})
      ON CONFLICT (sn,login_type,login_value) DO UPDATE SET source_path=EXCLUDED.source_path,last_seen=EXCLUDED.last_seen`;
    if (genieacsId) await tx`INSERT INTO cpe_identity_history (sn,identity_type,identity_value,source_path,first_seen,last_seen)
      VALUES (${sn},'genieacs_id',${String(genieacsId)},'_id',${observedAt},${observedAt})
      ON CONFLICT (sn,identity_type,identity_value) DO UPDATE SET source_path=EXCLUDED.source_path,last_seen=EXCLUDED.last_seen`;
    if (mac) await tx`INSERT INTO cpe_identity_history (sn,identity_type,identity_value,source_path,first_seen,last_seen)
      VALUES (${sn},'mac',${String(mac).trim().toUpperCase()},${macPath || 'unknown'},${observedAt},${observedAt})
      ON CONFLICT (sn,identity_type,identity_value) DO UPDATE SET source_path=EXCLUDED.source_path,last_seen=EXCLUDED.last_seen`;
    for (const item of wifiRows(wifiClients)) {
      if (!item.mac) continue;
      await tx`INSERT INTO cpe_wifi_clients (sn,access_point,client_mac,ip_address,rssi,downlink_rate,uplink_rate,first_seen,last_seen)
        VALUES (${sn},${item.accessPoint || "desconhecido"},${item.mac},${item.ip || null},${validRssi(item.rssi) ? item.rssi : null},${Number.isFinite(item.downlinkRate) ? item.downlinkRate : null},${Number.isFinite(item.uplinkRate) ? item.uplinkRate : null},${observedAt},${observedAt})
        ON CONFLICT (sn,access_point,client_mac) DO UPDATE SET ip_address=EXCLUDED.ip_address,rssi=EXCLUDED.rssi,downlink_rate=EXCLUDED.downlink_rate,uplink_rate=EXCLUDED.uplink_rate,last_seen=EXCLUDED.last_seen`;
    }
    for (const item of wifiRows(neighbors)) {
      if (!item.mac) continue;
      await tx`INSERT INTO cpe_neighbors (sn,source,neighbor_mac,ip_address,hostname,interface_type,first_seen,last_seen)
        VALUES (${sn},${item.source},${item.mac},${item.ip || null},${item.hostname || null},${item.interfaceType || null},${observedAt},${observedAt})
        ON CONFLICT (sn,source,neighbor_mac) DO UPDATE SET ip_address=EXCLUDED.ip_address,hostname=EXCLUDED.hostname,interface_type=EXCLUDED.interface_type,last_seen=EXCLUDED.last_seen`;
    }
    // Uma CPE offline pode manter os mesmos parâmetros no Mongo por dias.
    if (online === false) return;
    for (const channel of wifiRows(wifiChannels)) {
      if (!Number.isInteger(channel.radioIndex) || !Number.isInteger(channel.channel) || channel.channel <= 0) continue;
      const [prev] = await tx`SELECT id,channel,bandwidth,is_auto,COALESCE(last_seen,changed_at) AS seen
        FROM cpe_wifi_channel_history WHERE sn=${sn} AND radio_index=${channel.radioIndex}
        ORDER BY changed_at DESC,id DESC LIMIT 1`;
      // Uma lacuna longa interrompe o intervalo. Não supor uso enquanto a CPE estava ausente.
      if (prev && prev.channel === channel.channel && prev.bandwidth === (channel.bandwidth ?? null)
          && prev.is_auto === (channel.isAuto ?? null)
          && observedAt >= new Date(prev.seen) && observedAt - new Date(prev.seen) <= 2 * cpuSampleIntervalMs()) {
        await tx`UPDATE cpe_wifi_channel_history SET last_seen=${observedAt} WHERE id=${prev.id}`;
      } else {
        await tx`INSERT INTO cpe_wifi_channel_history (sn,radio_index,channel,bandwidth,is_auto,is_dfs,changed_at,last_seen)
          VALUES (${sn},${channel.radioIndex},${channel.channel},${channel.bandwidth ?? null},${channel.isAuto ?? null},${channel.isDfs ?? null},${observedAt},${observedAt})`;
      }
    }
    for (const sample of wifiRows(wifiSiteSurvey)) {
      if (!sample.bssid || !sample.channel) continue;
      await tx`INSERT INTO cpe_wifi_site_survey_samples (sn,ssid,bssid,channel,bandwidth,rssi,collected_at)
        VALUES (${sn},${sample.ssid || null},${sample.bssid},${sample.channel},${sample.bandwidth || null},${sample.rssi},${observedAt})`;
    }
  });
}

export async function markCpesMissingFromInventory(seenSns, duplicateSns) {
  if (!sql) return 0;
  const seen = seenSns.size ? sql.array([...seenSns]) : sql`ARRAY[]::text[]`;
  const duplicates = duplicateSns.size ? sql.array([...duplicateSns]) : sql`ARRAY[]::text[]`;
  const rows = await sql`UPDATE cpe_current_state SET online=FALSE,in_inventory=FALSE
    WHERE sn NOT IN (SELECT sn FROM cpe_archives) AND in_inventory=TRUE
      AND NOT (sn=ANY(${seen})) AND NOT (sn=ANY(${duplicates}))
    RETURNING sn`;
  return rows.length;
}

export async function purgeOldHistoryData() {
  if (!sql) return;
  const retention = cpuSampleRetentionDays();
  const diffRetention = cpeDiffRetentionDays();
  await sql`DELETE FROM cpe_traffic_samples WHERE sampled_at < NOW() - (${retention} * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_cpu_samples WHERE collected_at < NOW() - (${retention} * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_reboot_events WHERE sn NOT IN (SELECT sn FROM cpe_archives) AND detected_at < NOW() - (30 * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_wifi_site_survey_samples WHERE collected_at < NOW() - (7 * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_wifi_clients WHERE last_seen < NOW() - (7 * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_neighbors WHERE last_seen < NOW() - (7 * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_wifi_channel_history WHERE COALESCE(last_seen,changed_at) < NOW() - (7 * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_changes WHERE changed_at < NOW() - ((CASE WHEN category = 'dns' THEN ${dnsRetentionDays}::int ELSE ${diffRetention}::int END) * INTERVAL '1 day')`;
  await sql`DELETE FROM cpe_snapshots WHERE captured_at < NOW() - (${diffRetention} * INTERVAL '1 day')`;
}

export async function getCpeLifecycleSummary() {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const [state] = await sql`SELECT
    count(*)::int AS tracked,
    count(*) FILTER (WHERE in_inventory=TRUE AND online=TRUE)::int AS online,
    count(*) FILTER (WHERE COALESCE(last_inform,observed_at) < NOW() - INTERVAL '7 days' AND (in_inventory=FALSE OR online=FALSE) AND NOT (in_inventory=FALSE AND observed_at < NOW() - INTERVAL '30 days'))::int AS abandoned,
    count(*) FILTER (WHERE in_inventory=FALSE AND observed_at < NOW() - INTERVAL '30 days')::int AS archived
    FROM cpe_current_state WHERE sn NOT IN (SELECT sn FROM cpe_archives)`;
  return { ...state, abandonmentDays: 7, archiveDays: 30 };
}

export async function getCpeCurrentState(sn) {
  if (!sql) return null;
  const rows = await sql`SELECT sn,genieacs_id AS "genieacsId",manufacturer,model,firmware,hardware,mac,login_value AS "loginValue",login_path AS "loginPath",wan_ip AS "wanIp",last_inform AS "lastInform",online,current_fields AS fields,observed_at AS "observedAt" FROM cpe_current_state WHERE sn=${sn}`;
  return rows[0] ? { ...rows[0], fields: sanitizeSnapshotFields(rows[0].fields) } : null;
}

export async function getCpeChanges(sn, limit = 500, dnsOnly = false) {
  const safeLimit = Math.min(2000, Math.max(1, Number(limit) || 500));
  const rows = await sql`SELECT field_path AS "fieldPath",category,old_value AS "oldValue",new_value AS "newValue",changed_at AS "changedAt" FROM cpe_changes WHERE sn=${sn}
    AND (NOT ${dnsOnly}::boolean OR category='dns')
    AND changed_at >= NOW() - ((CASE WHEN category='dns' THEN ${dnsRetentionDays}::int ELSE ${cpeDiffRetentionDays()}::int END) * INTERVAL '1 day')
    ORDER BY changed_at DESC,id DESC LIMIT ${safeLimit}`;
  return rows.filter(row => isSnapshotPathAllowed(row.fieldPath));
}

export async function compareCpeSnapshot(sn, currentFields) {
  const safeFields = sanitizeSnapshotFields(currentFields);
  const latest = await sql`SELECT fields,captured_at AS "capturedAt" FROM cpe_snapshots WHERE sn=${sn} ORDER BY captured_at DESC LIMIT 1`;
  const before = sanitizeSnapshotFields(latest[0]?.fields || {});
  const paths = new Set([...Object.keys(before), ...Object.keys(safeFields)]);
  const changes = [];
  for (const path of paths) {
    if (!isSnapshotPathAllowed(path)) continue;
    const oldValue = Object.hasOwn(before, path) ? before[path] : null;
    const newValue = Object.hasOwn(safeFields, path) ? safeFields[path] : null;
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) changes.push({ fieldPath: path, category: changeCategory(path), oldValue, newValue });
  }
  return { snapshotAt: latest[0]?.capturedAt || null, changes };
}

export async function getCpeLifecycle(sn, limit = 200) {
  const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 200));
  return sql`
    SELECT event_type AS "eventType", occurred_at AS "occurredAt", details
    FROM cpe_lifecycle_events WHERE sn=${sn} AND event_type='login_changed'
    ORDER BY "occurredAt" DESC LIMIT ${safeLimit}`;
}

export async function getCpeTimeline(sn, days = 7) {
  const safeDays = Math.min(30, Math.max(1, Number.parseInt(String(days), 10) || 7));
  const items = await sql`
    SELECT occurred_at AS "occurredAt",event_type AS "eventType",'lifecycle' AS category,details
    FROM cpe_lifecycle_events WHERE sn=${sn} AND event_type='login_changed' AND occurred_at >= NOW() - (${safeDays} * INTERVAL '1 day')
    UNION ALL
    SELECT changed_at AS "occurredAt",'parameter_changed' AS "eventType",'configuration' AS category,
      jsonb_build_object('fieldPath',field_path,'category',category,'oldValue',old_value,'newValue',new_value) AS details
    FROM cpe_changes WHERE sn=${sn} AND changed_at >= NOW() - (${safeDays} * INTERVAL '1 day') AND field_path NOT LIKE '%.Channel'
    UNION ALL
    SELECT changed_at AS "occurredAt",'wifi_channel_changed' AS "eventType",'wifi' AS category,
      jsonb_build_object('radioIndex',radio_index,'channel',channel,'bandwidth',bandwidth,'isAuto',is_auto,'isDfs',is_dfs) AS details
    FROM cpe_wifi_channel_history WHERE sn=${sn} AND changed_at >= NOW() - (${safeDays} * INTERVAL '1 day')
    UNION ALL
    SELECT detected_at AS "occurredAt",'reboot_detected' AS "eventType",'telemetry' AS category,
      jsonb_build_object('reason',reported_reason,'previousUptimeSeconds',previous_uptime_seconds,'uptimeSeconds',uptime_seconds,'droppedSeconds',dropped_seconds,'parameterPath',parameter_path) AS details
    FROM cpe_reboot_events WHERE sn=${sn} AND detected_at >= NOW() - (${safeDays} * INTERVAL '1 day')
    ORDER BY "occurredAt" DESC LIMIT 1000`;
  return { periodDays: safeDays, items };
}

export async function getCpeReboots(sn, days = 7) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const safeDays = Math.min(30, Math.max(1, Number.parseInt(String(days), 10) || 7));
  const [countRows, items, stateRows] = await Promise.all([
    sql`SELECT count(*)::int AS count FROM cpe_reboot_events WHERE sn=${sn} AND detected_at >= NOW() - (${safeDays} * INTERVAL '1 day')`,
    sql`SELECT detected_at AS "detectedAt",previous_uptime_seconds AS "previousUptimeSeconds",uptime_seconds AS "uptimeSeconds",dropped_seconds AS "droppedSeconds",reported_reason AS reason,parameter_path AS "parameterPath" FROM cpe_reboot_events WHERE sn=${sn} AND detected_at >= NOW() - (${safeDays} * INTERVAL '1 day') ORDER BY detected_at DESC LIMIT 200`,
    sql`SELECT uptime_seconds AS "uptimeSeconds",parameter_path AS "parameterPath",sampled_at AS "sampledAt" FROM cpe_uptime_state WHERE sn=${sn}`
  ]);
  const state = stateRows[0] || null;
  return {
    periodDays: safeDays,
    count: countRows[0]?.count || 0,
    items,
    latestUptimeSeconds: state ? Number(state.uptimeSeconds) : null,
    latestSampleAt: state?.sampledAt || null,
    parameterPath: state?.parameterPath || null,
    sampleIntervalMinutes: Math.round(cpuSampleIntervalMs() / 60000)
  };
}

export async function getCpeStabilitySummary() {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const recentWindowMs = cpuSampleIntervalMs() * 3;
  const [uptimeRows, rebootRows, modelRows, stabilityByManufacturer] = await Promise.all([
    sql`SELECT count(*)::int AS "uptimeTracked",round(avg(uptime_seconds))::bigint AS "averageUptimeSeconds" FROM cpe_uptime_state WHERE sn NOT IN (SELECT sn FROM cpe_archives) AND sampled_at >= NOW() - (${recentWindowMs} * INTERVAL '1 millisecond')`,
    sql`SELECT count(*)::int AS "rebootCount7d",count(DISTINCT sn)::int AS "devicesRebooted7d" FROM cpe_reboot_events WHERE sn NOT IN (SELECT sn FROM cpe_archives) AND detected_at >= NOW() - INTERVAL '7 days'`,
    sql`SELECT COALESCE(NULLIF(state.manufacturer,''),'Não informado') AS manufacturer,COALESCE(NULLIF(state.model,''),'Modelo não informado') AS model,count(*)::int AS "rebootCount",count(DISTINCT events.sn)::int AS devices FROM cpe_reboot_events events JOIN cpe_current_state state ON state.sn=events.sn WHERE events.sn NOT IN (SELECT sn FROM cpe_archives) AND events.detected_at >= NOW() - INTERVAL '7 days' GROUP BY state.manufacturer,state.model ORDER BY count(*) DESC,count(DISTINCT events.sn) DESC,state.manufacturer,state.model LIMIT 10`,
    sql`SELECT COALESCE(NULLIF(trim(c.manufacturer), ''), 'Não informado') AS manufacturer,
          count(*)::int AS total, count(u.sn)::int AS tracked,
          count(*) FILTER (WHERE u.uptime_seconds > 86400)::int AS stable
        FROM cpe_current_state c
        LEFT JOIN cpe_uptime_state u ON u.sn = c.sn
          AND u.sampled_at >= NOW() - (${recentWindowMs} * INTERVAL '1 millisecond')
        WHERE c.sn NOT IN (SELECT sn FROM cpe_archives) AND c.in_inventory AND trim(c.sn) <> ''
        GROUP BY 1 ORDER BY 1`
  ]);
  return {
    stabilityByManufacturer,
    uptimeTracked: uptimeRows[0]?.uptimeTracked || 0,
    averageUptimeSeconds: uptimeRows[0]?.averageUptimeSeconds == null ? null : Number(uptimeRows[0].averageUptimeSeconds),
    rebootCount7d: rebootRows[0]?.rebootCount7d || 0,
    devicesRebooted7d: rebootRows[0]?.devicesRebooted7d || 0,
    modelsWithMostReboots: modelRows,
    sampleIntervalMinutes: Math.round(cpuSampleIntervalMs() / 60000)
  };
}

export async function getCpeWifiSummary() {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const observationWindowMs = cpuSampleIntervalMs() * 2;
  const rows = await sql`
    SELECT
      count(*)::int AS "clientsObserved",
      count(*) FILTER (WHERE rssi BETWEEN -100 AND -1)::int AS "clientsWithRssiDbm",
      round(avg(rssi) FILTER (WHERE rssi BETWEEN -100 AND -1))::int AS "averageRssiDbm",
      count(DISTINCT sn)::int AS "cpesWithWifiClients",
      count(*) FILTER (WHERE rssi BETWEEN -100 AND -71)::int AS "weakSignalClients"
    FROM cpe_wifi_clients
    WHERE sn NOT IN (SELECT sn FROM cpe_archives) AND last_seen >= NOW() - (${observationWindowMs} * INTERVAL '1 millisecond')`;
  return {
    ...rows[0],
    averageRssiDbm: rows[0]?.averageRssiDbm == null ? null : Number(rows[0].averageRssiDbm),
    observationWindowMinutes: Math.round(observationWindowMs / 60000)
  };
}

export async function getCpeFirmwareInventory(recommendations = []) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const rows = await sql`
    SELECT COALESCE(NULLIF(manufacturer,''),'Não informado') AS manufacturer,
      COALESCE(NULLIF(model,''),'Modelo não informado') AS model,
      COALESCE(NULLIF(firmware,''),'') AS firmware,count(*)::int AS devices
    FROM cpe_current_state WHERE sn NOT IN (SELECT sn FROM cpe_archives) AND in_inventory=TRUE
    GROUP BY manufacturer,model,firmware ORDER BY manufacturer,model,firmware`;
  const recommendationMap = new Map(recommendations.map(item => [`${String(item.manufacturer).trim().toLocaleLowerCase()}\u0000${String(item.model).trim().toLocaleLowerCase()}`, String(item.version).trim()]));
  const models = new Map();
  for (const row of rows) {
    const key = `${row.manufacturer.toLocaleLowerCase()}\u0000${row.model.toLocaleLowerCase()}`;
    if (!models.has(key)) models.set(key, { manufacturer: row.manufacturer, model: row.model, devices: 0, versions: [] });
    const item = models.get(key);
    item.devices += row.devices;
    item.versions.push({ firmware: row.firmware, devices: row.devices });
  }
  let configuredDevices = 0, compliantDevices = 0, configuredModels = 0;
  const items = [...models.values()].map(item => {
    const recommendedFirmware = recommendationMap.get(`${item.manufacturer.toLocaleLowerCase()}\u0000${item.model.toLocaleLowerCase()}`) || '';
    const compliantDevicesForModel = recommendedFirmware ? item.versions.find(version => version.firmware === recommendedFirmware)?.devices || 0 : 0;
    if (recommendedFirmware) {
      configuredModels++;
      configuredDevices += item.devices;
      compliantDevices += compliantDevicesForModel;
    }
    return { ...item, versions: item.versions.map(version => ({ ...version, firmware: version.firmware || 'Firmware não informado' })), recommendedFirmware, compliantDevices: compliantDevicesForModel };
  }).sort((a, b) => b.devices - a.devices || a.manufacturer.localeCompare(b.manufacturer) || a.model.localeCompare(b.model));
  return {
    totalModels: items.length,
    configuredModels,
    configuredDevices,
    compliantDevices,
    nonCompliantDevices: Math.max(0, configuredDevices - compliantDevices),
    compliancePercent: configuredDevices ? Math.round(compliantDevices * 100 / configuredDevices) : null,
    models: items
  };
}

export async function getCpeLoginHistory(sn) {
  return sql`SELECT login_type AS "loginType",login_value AS "loginValue",source_path AS "sourcePath",first_seen AS "firstSeen",last_seen AS "lastSeen" FROM cpe_login_history WHERE sn=${sn} ORDER BY last_seen DESC`;
}

export async function getCpeIdentityHistory(sn) {
  return sql`SELECT identity_type AS "identityType",identity_value AS "identityValue",source_path AS "sourcePath",
    first_seen AS "firstSeen",last_seen AS "lastSeen"
    FROM cpe_identity_history WHERE sn=${sn} ORDER BY last_seen DESC`;
}

export async function getCpeNeighbors(sn) {
  const observationWindowMs = cpuSampleIntervalMs() * 2;
  return sql`SELECT source,neighbor_mac AS mac,ip_address AS ip,hostname,interface_type AS "interfaceType",first_seen AS "firstSeen",last_seen AS "lastSeen",last_seen >= NOW() - (${observationWindowMs} * INTERVAL '1 millisecond') AS "recentlyObserved" FROM cpe_neighbors WHERE sn=${sn} ORDER BY source,hostname,ip_address`;
}

export async function getCpeWifiClients(sn) {
  const observationWindowMs = cpuSampleIntervalMs() * 2;
  return sql`SELECT access_point AS "accessPoint",client_mac AS mac,ip_address AS ip,rssi,downlink_rate AS "downlinkRate",uplink_rate AS "uplinkRate",first_seen AS "firstSeen",last_seen AS "lastSeen",last_seen >= NOW() - (${observationWindowMs} * INTERVAL '1 millisecond') AS "recentlyObserved" FROM cpe_wifi_clients WHERE sn=${sn} ORDER BY access_point,client_mac`;
}

export async function getCpeWifiChannelHistory(sn) {
  return sql`SELECT radio_index AS "radioIndex",channel,bandwidth,is_auto AS "isAuto",is_dfs AS "isDfs",changed_at AS "changedAt",last_seen AS "lastSeen" FROM cpe_wifi_channel_history WHERE sn=${sn} ORDER BY changed_at DESC,id DESC LIMIT 2000`;
}

export async function getCpeWifiSiteSurvey(sn) {
  return sql`SELECT ssid,bssid,channel,bandwidth,rssi,collected_at AS "collectedAt" FROM cpe_wifi_site_survey_samples WHERE sn=${sn} AND collected_at > NOW() - INTERVAL '7 days' ORDER BY collected_at DESC,rssi DESC,id DESC LIMIT 15001`;
}

export async function getCpeSnapshots(sn, limit = 200) {
  const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 200));
  const rows = await sql`SELECT captured_at AS "capturedAt",fields FROM cpe_snapshots WHERE sn=${sn} ORDER BY captured_at DESC LIMIT ${safeLimit}`;
  return rows.map(row => ({ ...row, fields: sanitizeSnapshotFields(row.fields) }));
}

export async function getCpeHardwareHistory(sn, hours = 24) {
  if (!sql) return [];
  const safeHours = Math.min(24 * 30, Math.max(1, Number.parseInt(String(hours), 10) || 24));
  const rows = await sql`SELECT captured_at AS timestamp,fields FROM cpe_snapshots
    WHERE sn=${sn} AND captured_at >= NOW() - (${safeHours} * INTERVAL '1 hour')
    ORDER BY captured_at ASC LIMIT 2000`;
  const metric = (fields, key) => typeof fields?.[key] === "number" && Number.isFinite(fields[key]) ? fields[key] : null;
  return rows.map(row => ({
    timestamp: new Date(row.timestamp).toISOString(),
    cpuPercent: metric(row.fields, "Hardware.CPUPercent"),
    ramUsedPercent: metric(row.fields, "Hardware.RAMUsedPercent"),
    temperatureC: metric(row.fields, "Hardware.TemperatureC"),
    opticalRxDbm: metric(row.fields, "Optical.RX")
  }));
}

export async function purgeOldCpuSamples() {
  if (!sql) return;
  await sql`DELETE FROM cpe_cpu_samples WHERE collected_at < NOW() - (${cpuSampleRetentionDays()} * INTERVAL '1 day')`;
}

export async function closeHistoryStore() {
  if (sql) await sql.end({ timeout: 5 });
  sql = null;
}

export async function recordTraffic(sn, samples, uptime) {
  if (!sql || !samples.length) return;
  const cleanSn = sanitizeMongoValue(sn);
  const cleanSamples = sanitizeMongoValue(samples);
  const cleanUptime = sanitizeMongoValue(uptime);
  const rows = cleanSamples.map(sample => ({ sn: cleanSn, ...sample, uptime: cleanUptime?.seconds ?? null }));
  await sql`INSERT INTO cpe_traffic_samples ${sql(rows)} ON CONFLICT DO NOTHING`;
}

export async function getTraffic(sn, hours) {
  const db = postgresClient();
  const limit = hours > 720 ? 8000 : 5000;
  const rows = await hasSimulation(db) ? await simulationTraffic(db, sn, hours, limit + 1)
    : await db`SELECT sampled_at, network, source, direction, bytes::text, uptime::float8
    FROM cpe_traffic_samples WHERE sn = ${sn} AND sampled_at >= NOW() - (${hours} * INTERVAL '1 hour')
    ORDER BY sampled_at DESC, network, source, direction LIMIT ${limit + 1}`;
  return { items: trafficRates(rows.slice(0, limit)), truncated: rows.length > limit };
}

export async function migrateLoginOnlyLifecycleHistory(backupReference) {
  if (!sql) throw new Error("Banco PostgreSQL do Analytics não configurado.");
  const reference = String(backupReference || "").trim().slice(0, 500);
  if (!reference) throw new Error("Informe a referência do backup PostgreSQL antes da migração.");

  return sql.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('genieanalytics-login-only-lifecycle-v1'))`;
    const migrationKey = "login-only-lifecycle-v1";
    if ((await tx`SELECT 1 FROM app_migrations WHERE migration_key=${migrationKey}`).length) {
      return { applied: false, alreadyApplied: true };
    }
    const [events] = await tx`WITH removed AS (
      DELETE FROM cpe_lifecycle_events WHERE event_type <> 'login_changed' RETURNING 1
    ) SELECT count(*)::int AS count FROM removed`;
    const [identities] = await tx`WITH removed AS (
      DELETE FROM cpe_identity_history RETURNING 1
    ) SELECT count(*)::int AS count FROM removed`;
    const details = {
      backupReference: reference,
      deletedLifecycleEvents: events.count,
      deletedIdentityRows: identities.count
    };
    await tx`INSERT INTO app_migrations (migration_key,details)
      VALUES (${migrationKey},${tx.json(details)}) ON CONFLICT (migration_key) DO NOTHING`;
    return { applied: true, ...details };
  });
}
