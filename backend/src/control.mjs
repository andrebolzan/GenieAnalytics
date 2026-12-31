import { postgresClient } from "./history.mjs";

const MIGRATION_KEY = "mongo-control-to-postgresql-v1";
const SERIAL_KEY_MIGRATION = "cpe-history-device-id-to-sn-v1";

const userSelect = `username,device_profile AS "deviceProfile",salt,password_hash AS "passwordHash",role,active,
  must_change_password AS "mustChangePassword",created_at AS "createdAt",created_by AS "createdBy",
  updated_at AS "updatedAt",updated_by AS "updatedBy",password_changed_at AS "passwordChangedAt"`;

const connectionSelect = `id,name,database_name AS "database",source,env_key AS "envKey",active,
  created_at AS "createdAt",updated_at AS "updatedAt",updated_by AS "updatedBy",uri_encrypted AS "uriEncrypted"`;

export async function controlMigrationComplete() {
  const rows = await postgresClient()`SELECT 1 FROM app_migrations WHERE migration_key=${MIGRATION_KEY}`;
  return rows.length > 0;
}

async function migrateExistingHistoryKeys(operationalDatabase) {
  if (!operationalDatabase) return;
  const sql = postgresClient();
  if ((await sql`SELECT 1 FROM app_migrations WHERE migration_key=${SERIAL_KEY_MIGRATION}`).length) return;
  const keys = await sql`SELECT device_id AS id FROM cpe_cpu_samples UNION SELECT device_id AS id FROM cpe_locations`;
  const serialCache = new Map();
  for (const { id } of keys) {
    const device = await operationalDatabase.collection("devices").findOne({ _id: id }, { projection: { _id: 0, "_deviceId._SerialNumber": 1 } });
    const sn = String(device?._deviceId?._SerialNumber || "").trim();
    if (!sn) continue;
    let unique = serialCache.get(sn);
    if (unique === undefined) {
      unique = await operationalDatabase.collection("devices").countDocuments({ "_deviceId._SerialNumber": sn }, { limit: 2 }) === 1;
      serialCache.set(sn, unique);
    }
    if (!unique) continue;
    await sql.begin(async tx => {
      await tx`UPDATE cpe_cpu_samples SET device_id=${sn} WHERE device_id=${id}`;
      const collision = await tx`SELECT 1 FROM cpe_locations WHERE device_id=${sn}`;
      if (!collision.length) await tx`UPDATE cpe_locations SET device_id=${sn} WHERE device_id=${id}`;
    });
  }
  await sql`INSERT INTO app_migrations (migration_key,details) VALUES (${SERIAL_KEY_MIGRATION},${sql.json({ candidates: keys.length })}) ON CONFLICT (migration_key) DO NOTHING`;
}

export async function initializeControlStore({ legacyDatabase, operationalDatabase, bootstrapUser, mode, environmentConnections, encryptConnectionUri }) {
  const sql = postgresClient();
  await migrateExistingHistoryKeys(operationalDatabase);
  const migration = await sql`SELECT migration_key FROM app_migrations WHERE migration_key=${MIGRATION_KEY}`;
  if (!migration.length) {
    const users = legacyDatabase ? await legacyDatabase.collection("users").find({}, {
      projection: { _id: 0, username: 1, salt: 1, passwordHash: 1, role: 1, active: 1, mustChangePassword: 1, createdAt: 1, createdBy: 1, updatedAt: 1, updatedBy: 1, passwordChangedAt: 1 }
    }).toArray() : [];
    const settings = legacyDatabase ? await legacyDatabase.collection("settings").find({ _id: { $in: ["runtime-mode", "application"] } }).toArray() : [];
    const connections = legacyDatabase ? await legacyDatabase.collection("connections").find({}, {
      projection: { _id: 1, name: 1, database: 1, uri: 1, source: 1, envKey: 1, active: 1, createdAt: 1, updatedAt: 1, updatedBy: 1 }
    }).toArray() : [];
    const cpuSamples = legacyDatabase ? await legacyDatabase.collection("cpeCpuSamples").find({}, {
      projection: { _id: 1, deviceId: 1, value: 1, parameterPath: 1, parameterTimestamp: 1, collectedAt: 1 }
    }).toArray() : [];
    const locations = legacyDatabase ? await legacyDatabase.collection("cpeLocations").find({}, {
      projection: { _id: 0, deviceId: 1, cep: 1, street: 1, complement: 1, neighborhood: 1, city: 1, state: 1, latitude: 1, longitude: 1, updatedBy: 1, updatedAt: 1 }
    }).toArray() : [];
    const serialCache = new Map();
    const serialFor = async legacyId => {
      if (serialCache.has(legacyId)) return serialCache.get(legacyId);
      const device = operationalDatabase ? await operationalDatabase.collection("devices").findOne({ _id: String(legacyId) }, { projection: { _id: 0, "_deviceId._SerialNumber": 1 } }) : null;
      const sn = String(device?._deviceId?._SerialNumber || "").trim();
      const unique = Boolean(sn) && await operationalDatabase.collection("devices").countDocuments({ "_deviceId._SerialNumber": sn }, { limit: 2 }) === 1;
      const resolved = unique ? sn : null;
      serialCache.set(legacyId, resolved);
      return resolved;
    };

    await sql.begin(async tx => {
      for (const user of users) {
        if (!user.username || !user.salt || !user.passwordHash) continue;
        await tx`INSERT INTO app_users (username,salt,password_hash,role,active,must_change_password,created_at,created_by,updated_at,updated_by,password_changed_at)
          VALUES (${user.username},${user.salt},${user.passwordHash},${user.role === "admin" ? "admin" : "viewer"},${user.active !== false},${user.mustChangePassword !== false},${user.createdAt || new Date()},${user.createdBy || null},${user.updatedAt || null},${user.updatedBy || null},${user.passwordChangedAt || null})
          ON CONFLICT (username) DO NOTHING`;
      }
      for (const item of settings) {
        const value = item._id === "application" ? (item.value || {}) : { mode: item.mode, initializedAt: item.initializedAt };
        await tx`INSERT INTO app_settings (setting_key,value,updated_at) VALUES (${item._id},${tx.json(value)},NOW()) ON CONFLICT (setting_key) DO NOTHING`;
      }
      for (const item of connections) {
        if (!item.uri) continue;
        const uri = String(item.uri);
        if (!/^mongodb(?:\+srv)?:\/\//i.test(uri) || uri.length > 2048 || typeof encryptConnectionUri !== "function") {
          throw new Error("Conexão MongoDB legada inválida; migração cancelada para evitar persistir credenciais sem criptografia.");
        }
        const encryptedUri = encryptConnectionUri(uri);
        await tx`INSERT INTO mongo_connections (id,name,database_name,uri_encrypted,source,env_key,active,created_at,updated_at,updated_by)
          VALUES (${String(item._id)},${item.name || "Conexão importada"},${item.database || "genieacs"},${tx.json(encryptedUri)},${item.source || "saved"},${item.envKey || null},${item.active === true},${item.createdAt || new Date()},${item.updatedAt || null},${item.updatedBy || null})
          ON CONFLICT (id) DO NOTHING`;
      }
      for (const sample of cpuSamples) {
        const value = Number(sample.value);
        if (!sample._id || !sample.deviceId || !Number.isFinite(value) || value < 0 || value > 100 || !sample.parameterPath) continue;
        const sn = await serialFor(sample.deviceId);
        if (!sn) continue;
        await tx`INSERT INTO cpe_cpu_samples (device_id,value,parameter_path,parameter_timestamp,collected_at,legacy_mongo_id)
          VALUES (${sn},${value},${String(sample.parameterPath)},${sample.parameterTimestamp || null},${sample.collectedAt || new Date()},${String(sample._id)})
          ON CONFLICT DO NOTHING`;
      }
      for (const item of locations) {
        const latitude = Number(item.latitude), longitude = Number(item.longitude);
        if (!item.deviceId || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) continue;
        const sn = await serialFor(item.deviceId);
        if (!sn) continue;
        await tx`INSERT INTO cpe_locations (device_id,cep,street,complement,neighborhood,city,state,latitude,longitude,updated_by,updated_at)
          VALUES (${sn},${String(item.cep || "")},${String(item.street || "")},${String(item.complement || "")},${String(item.neighborhood || "")},${String(item.city || "")},${String(item.state || "").slice(0,2)},${latitude},${longitude},${String(item.updatedBy || "legacy-migration")},${item.updatedAt || new Date()})
          ON CONFLICT (device_id) DO NOTHING`;
      }
      await tx`INSERT INTO app_migrations (migration_key,details) VALUES (${MIGRATION_KEY},${tx.json({ importedUsers: users.length, importedConnections: connections.length, importedCpuSamples: cpuSamples.length, importedLocations: locations.length, source: legacyDatabase ? "mongo-control" : "fresh-install" })})`;
    });
  }

  const userCount = await sql`SELECT count(*)::int AS count FROM app_users`;
  if (!userCount[0].count) {
    if (!bootstrapUser) throw new Error("Defina ANALYTICS_INITIAL_ADMIN_PASSWORD para criar o administrador inicial no PostgreSQL");
    await sql`INSERT INTO app_users (username,salt,password_hash,role,active,must_change_password,created_at) VALUES (${bootstrapUser.username},${bootstrapUser.salt},${bootstrapUser.passwordHash},'admin',TRUE,TRUE,NOW()) ON CONFLICT (username) DO NOTHING`;
  }

  const modeRows = await sql`SELECT value FROM app_settings WHERE setting_key='runtime-mode'`;
  if (modeRows.length && modeRows[0].value.mode !== mode) throw new Error(`Modo do processo (${mode}) diverge do PostgreSQL (${modeRows[0].value.mode}); inicialização bloqueada`);
  if (!modeRows.length) await sql`INSERT INTO app_settings (setting_key,value) VALUES ('runtime-mode',${sql.json({ mode, initializedAt: new Date() })})`;

  for (const item of environmentConnections) {
    if (await sql`SELECT 1 FROM mongo_connections WHERE env_key=${item.envKey}`.then(rows => rows.length)) continue;
    const active = !(await sql`SELECT 1 FROM mongo_connections WHERE active=TRUE LIMIT 1`).length && item.preferred;
    await sql`INSERT INTO mongo_connections (id,name,database_name,uri_encrypted,source,env_key,active,created_at)
      VALUES (${item.id},${item.name},${item.database},${sql.json(item.uriEncrypted)},'environment',${item.envKey},${active},NOW())`;
  }
}

export async function getAppUser(username) {
  const rows = await postgresClient()`SELECT ${postgresClient().unsafe(userSelect)} FROM app_users WHERE username=${username} AND active=TRUE`;
  return rows[0] || null;
}

export async function listAppUsers() {
  return postgresClient()`SELECT username,device_profile AS "deviceProfile",role,active,must_change_password AS "mustChangePassword",created_at AS "createdAt",created_by AS "createdBy",updated_at AS "updatedAt" FROM app_users ORDER BY username`;
}

export async function createAppUser(user) {
  const rows = await postgresClient()`INSERT INTO app_users (username,salt,password_hash,role,device_profile,active,must_change_password,created_at,created_by) VALUES (${user.username},${user.salt},${user.passwordHash},${user.role},${user.deviceProfile || "atendimento"},TRUE,TRUE,NOW(),${user.createdBy}) ON CONFLICT (username) DO NOTHING RETURNING username`;
  return rows.length > 0;
}

export async function ensureQaAttendanceUser(user) {
  await postgresClient()`INSERT INTO app_users (username,salt,password_hash,role,active,must_change_password,device_profile,created_at,created_by,updated_at,updated_by,password_changed_at)
    VALUES ('user',${user.salt},${user.passwordHash},'viewer',TRUE,FALSE,'atendimento',NOW(),'qa-bootstrap',NOW(),'qa-bootstrap',NOW())
    ON CONFLICT (username) DO UPDATE SET salt=EXCLUDED.salt,password_hash=EXCLUDED.password_hash,role='viewer',active=TRUE,
      must_change_password=FALSE,device_profile='atendimento',updated_at=NOW(),updated_by='qa-bootstrap',password_changed_at=NOW()`;
}

export async function ensureQaAdminProfile() {
  const rows = await postgresClient()`UPDATE app_users SET role='admin',device_profile='gerencia',updated_at=NOW(),updated_by='qa-bootstrap'
    WHERE username='admin' AND active=TRUE RETURNING username`;
  return rows.length > 0;
}

export async function updateAppUser(username, updates, actor) {
  const sql = postgresClient();
  return sql.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('app-user-management'))`;
    const rows = await tx`SELECT role,active,device_profile FROM app_users WHERE username=${username} FOR UPDATE`;
    if (!rows.length) return { found: false };
    const current = rows[0];
    const active = updates.active ?? current.active;
    const role = updates.role ?? current.role;
    const profile=updates.deviceProfile ?? current.device_profile;
    if (current.role === "admin" && current.active && (!active || role !== "admin")) {
      const admins = await tx`SELECT count(*)::int AS count FROM app_users WHERE role='admin' AND active=TRUE`;
      if (admins[0].count <= 1) return { lastAdmin: true };
    }
    await tx`UPDATE app_users SET active=${active},role=${role},device_profile=${profile},updated_at=NOW(),updated_by=${actor} WHERE username=${username}`;
    return { found: true, active, role, revoked: !active || current.role!==role || profile!==current.device_profile };
  });
}

export async function resetAppUserPassword(username, credentials, actor) {
  const rows = await postgresClient()`UPDATE app_users SET salt=${credentials.salt},password_hash=${credentials.passwordHash},must_change_password=TRUE,updated_at=NOW(),updated_by=${actor} WHERE username=${username} RETURNING username`;
  return rows.length > 0;
}

export async function updateAppUserPassword(username, credentials) {
  const rows = await postgresClient()`UPDATE app_users SET salt=${credentials.salt},password_hash=${credentials.passwordHash},must_change_password=FALSE,password_changed_at=NOW() WHERE username=${username} AND active=TRUE RETURNING username`;
  return rows.length > 0;
}

export async function getAppSetting(key) {
  const rows = await postgresClient()`SELECT value FROM app_settings WHERE setting_key=${key}`;
  return rows[0]?.value ?? null;
}

export async function saveAppSetting(key, value, actor) {
  await postgresClient()`INSERT INTO app_settings (setting_key,value,updated_at,updated_by) VALUES (${key},${postgresClient().json(value)},NOW(),${actor}) ON CONFLICT (setting_key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW(),updated_by=EXCLUDED.updated_by`;
}

export async function listMongoConnections() {
  return postgresClient()`SELECT ${postgresClient().unsafe(connectionSelect.replaceAll(",", ","))} FROM mongo_connections ORDER BY name`;
}

export async function getMongoConnection(id) {
  const rows = await postgresClient()`SELECT * FROM mongo_connections WHERE id=${id}`;
  return rows[0] || null;
}

export async function insertMongoConnection(item) {
  await postgresClient()`INSERT INTO mongo_connections (id,name,database_name,uri_encrypted,source,active,created_at,updated_at,updated_by) VALUES (${item.id},${item.name},${item.database},${postgresClient().json(item.uriEncrypted)},'saved',FALSE,NOW(),NOW(),${item.updatedBy})`;
}

export async function updateMongoConnection(id, updates, actor) {
  const sql = postgresClient();
  const rows = await sql`UPDATE mongo_connections SET
    name=COALESCE(${updates.name ?? null},name),database_name=COALESCE(${updates.database ?? null},database_name),
    uri_encrypted=COALESCE(${updates.uriEncrypted ? sql.json(updates.uriEncrypted) : null}::jsonb,uri_encrypted),
    updated_at=NOW(),updated_by=${actor} WHERE id=${id} RETURNING id`;
  return rows.length > 0;
}

export async function activateMongoConnection(id) {
  const sql = postgresClient();
  return sql.begin(async tx => {
    const found = await tx`SELECT id FROM mongo_connections WHERE id=${id} FOR UPDATE`;
    if (!found.length) return false;
    await tx`UPDATE mongo_connections SET active=FALSE`;
    await tx`UPDATE mongo_connections SET active=TRUE,updated_at=NOW() WHERE id=${id}`;
    return true;
  });
}

export async function deleteMongoConnection(id) {
  const rows = await postgresClient()`DELETE FROM mongo_connections WHERE id=${id} AND active=FALSE AND source<>'environment' RETURNING id`;
  return rows.length > 0;
}

export async function activeMongoConnection() {
  const rows = await postgresClient()`SELECT * FROM mongo_connections WHERE active=TRUE LIMIT 1`;
  return rows[0] || null;
}

export async function getUserResourceAcl(username, resource) {
  const rows = await postgresClient()`SELECT can_read AS "canRead",can_write AS "canWrite" FROM app_acl WHERE username=${username} AND resource=${resource}`;
  return rows[0] || { canRead: false, canWrite: false };
}

export async function getUserDeviceProfile(username) {
  const rows = await postgresClient()`SELECT device_profile AS "deviceProfile" FROM app_users WHERE username=${username} AND active=TRUE`;
  return rows[0]?.deviceProfile || "atendimento";
}

export async function getMapAclRows() {
  return postgresClient()`SELECT u.username,u.role,u.device_profile AS "deviceProfile",a.username IS NULL AS inherited,u.active,COALESCE(a.can_read,FALSE) AS "canRead",COALESCE(a.can_write,FALSE) AS "canWrite" FROM app_users u LEFT JOIN app_acl a ON a.username=u.username AND a.resource='map' ORDER BY u.username`;
}

export async function saveUserResourceAcl(username, resource, permissions, actor) {
  await postgresClient()`INSERT INTO app_acl (username,resource,can_read,can_write,updated_by,updated_at)
    VALUES (${username},${resource},${permissions.canRead},${permissions.canWrite},${actor},NOW())
    ON CONFLICT (username,resource) DO UPDATE SET can_read=EXCLUDED.can_read,can_write=EXCLUDED.can_write,updated_by=EXCLUDED.updated_by,updated_at=NOW()`;
}

export function accountGroup(role,profile) {
  if (role==="admin") return "admin";
  if (profile==="gerencia" || profile==="gerente") return "gerente";
  return profile==="redes" ? "redes" : "atendimento";
}

export function groupFields(group) {
  if (!["admin","redes","gerente","atendimento"].includes(group)) return null;
  return {role:group==="admin"?"admin":"viewer",deviceProfile:
    group==="admin" || group==="gerente" ? "gerencia" : group};
}

export async function mapPermissions(session) {
  const profile=session.role==="admin" ? "gerencia" : session.authSource==="genieacs"
    ? session.deviceProfile : await getUserDeviceProfile(session.username);
  const group=accountGroup(session.role,profile);
  if (group==="admin") return {canRead:true,canWrite:true};
  if (group==="atendimento") return {canRead:false,canWrite:false};
  // External identities never inherit a same-named local user's exception.
  const user=session.authSource==="genieacs"? null :session.username;
  const [row]=await postgresClient()`SELECT can_read AS "canRead",can_write AS "canWrite"
    FROM app_acl WHERE resource='map' AND (username=${user} OR username=${"@group:"+group})
    ORDER BY (username=${user}) DESC LIMIT 1`;
  return row || {canRead:false,canWrite:false};
}
