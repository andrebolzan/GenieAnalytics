import { scanSerials, serialSummary } from "./serial-inventory.mjs";
import { eligibleSerial, readUptime, uptimePaths } from "./uptime.mjs";
import { trafficProjection, trafficSamples } from "./traffic.mjs";
import { calculateWifiScore, normalizeWifiClients } from "./wifi-score.mjs";
import Fastify from "fastify";
import { readFileSync, statfsSync } from "node:fs";
import os from "node:os";
import { randomBytes, randomUUID, scryptSync, createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { MongoClient } from "mongodb";
import fastifyStatic from "@fastify/static";

const httpsOptions = process.env.TLS_ENABLED === "false" ? {} : {
  https: {
    key: readFileSync(process.env.TLS_KEY_PATH || "/etc/letsencrypt/live/acs.fixfibra.net.br/privkey.pem"),
    cert: readFileSync(process.env.TLS_CERT_PATH || "/etc/letsencrypt/live/acs.fixfibra.net.br/fullchain.pem")
  }
};
const app = Fastify({ logger: true, ...httpsOptions });


import { installAuth, revokeSessions } from "./auth.mjs";
import { getTraffic, recordTraffic, captureCpeSnapshot, checkCpeAbandonmentAndArchiving, closeHistoryStore, compareCpeSnapshot, cpuSampleIntervalMs, cpuSampleRetentionDays, cpeDiffRetentionDays, deleteSavedReport, getCpeChanges, getCpeCurrentState, getCpeFirmwareInventory, getCpeLifecycle, getCpeLifecycleSummary, getCpeListProfile, getCpeLocations, getCpeLoginHistory, getCpeNeighbors, getCpeReboots, getCpeSnapshots, getCpeStabilitySummary, getCpeTimeline, getCpeWifiChannelHistory, getCpeWifiClients, getCpeWifiSiteSurvey, getCpeWifiSummary, getCpuSamples, historyAvailable, initHistoryStore, listSavedReports, markCpesMissingFromInventory, pingHistoryStore, purgeOldHistoryData, recordCpuSample, sanitizeSnapshotFields, saveCpeListProfile, saveCpeLocation, saveReport } from "./history.mjs";
import { activateMongoConnection, activeMongoConnection, controlMigrationComplete, createAppUser, deleteMongoConnection, getAppSetting, getMapAclRows, getMongoConnection, getUserResourceAcl, initializeControlStore, insertMongoConnection, listAppUsers, listMongoConnections, resetAppUserPassword, saveAppSetting, saveUserResourceAcl, updateAppUser, updateAppUserPassword, updateMongoConnection } from "./control.mjs";

const PORT = Number(process.env.PORT || 3080);
const HOST = "0.0.0.0";
const CPE_ONLINE_MINUTES = Math.max(10, Math.min(1440, Number(process.env.CPE_ONLINE_MINUTES || 180)));
const FRONTEND_DIST = process.env.FRONTEND_DIST || "/opt/genieacs/analytics/frontend/dist";
const APP_MODE = process.env.APP_MODE || "production";
const SERVE_FRONTEND = process.env.SERVE_FRONTEND !== "false";
const OPERATIONAL_DATABASE = process.env.MONGODB_DATABASE || "genieacs";
const URI = process.env.MONGODB_URI;

function mongoHost(uri) {
  try { return new URL(uri).hostname.toLowerCase().replace(/^\[|\]$/g, ""); }
  catch { return ""; }
}

function historyHost(uri) {
  try { return new URL(uri).hostname.toLowerCase().replace(/^\[|\]$/g, ""); }
  catch { return ""; }
}

function validateModeConfiguration() {
  if (!["production", "development"].includes(APP_MODE)) throw new Error("APP_MODE deve ser production ou development");
  if (!process.env.ANALYTICS_HISTORY_URL) throw new Error("ANALYTICS_HISTORY_URL deve apontar para o PostgreSQL do Analytics");
  if (APP_MODE === "development") {
    if (!OPERATIONAL_DATABASE.endsWith("_dev")) throw new Error("development exige banco operacional com sufixo _dev");
    if (process.env.MONGODB_DATABASE_2 && !process.env.MONGODB_DATABASE_2.endsWith("_dev")) throw new Error("development exige sufixo _dev no segundo banco operacional");
    const localHosts = new Set(["mongo", "history-db", "localhost", "127.0.0.1", "::1"]);
    for (const [label, uri] of [["MONGODB_URI", URI], ["MONGODB_URI_2", process.env.MONGODB_URI_2], ["ANALYTICS_AUTH_URI", process.env.ANALYTICS_AUTH_URI], ["ANALYTICS_LEGACY_CONTROL_URI", process.env.ANALYTICS_LEGACY_CONTROL_URI]]) {
      if (uri && !localHosts.has(mongoHost(uri))) throw new Error(`${label} em development deve apontar somente para MongoDB local`);
    }
    if (!localHosts.has(historyHost(process.env.ANALYTICS_HISTORY_URL))) throw new Error("ANALYTICS_HISTORY_URL em development deve apontar somente para PostgreSQL local");
  } else if (OPERATIONAL_DATABASE.endsWith("_dev") || (process.env.MONGODB_DATABASE_2 || "").endsWith("_dev") || new URL(process.env.ANALYTICS_HISTORY_URL).pathname.replace(/^\//, "").endsWith("_dev")) {
    throw new Error("production não pode usar databases com sufixo _dev");
  }
}

validateModeConfiguration();

if (!URI) {
  throw new Error("MONGODB_URI não definida");
}

const client = new MongoClient(URI, {
  serverSelectionTimeoutMS: 5000,
  appName: "genieacs-analytics"
});
let activeOperationalClient = client;

let database;
const startedAt = Date.now();

function passwordFields(password) {
  const salt = randomBytes(16).toString("hex");
  return { salt, passwordHash: scryptSync(password, salt, 64).toString("hex") };
}

const configSecret = createHash("sha256").update(process.env.ANALYTICS_CONFIG_KEY || process.env.ANALYTICS_AUTH_PASSWORD || "").digest();
function encryptValue(value) {
  if (!process.env.ANALYTICS_CONFIG_KEY && !process.env.ANALYTICS_AUTH_PASSWORD) throw new Error("Configure ANALYTICS_CONFIG_KEY para salvar conexões MongoDB.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", configSecret, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex"), value: encrypted.toString("hex") };
}
function decryptValue(envelope) {
  const decipher = createDecipheriv("aes-256-gcm", configSecret, Buffer.from(envelope.iv, "hex"));
  decipher.setAuthTag(Buffer.from(envelope.tag, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(envelope.value, "hex")), decipher.final()]).toString("utf8");
}

function validateConnectionUri(uri) {
  if (APP_MODE === "development" && !new Set(["mongo", "localhost", "127.0.0.1", "::1"]).has(mongoHost(uri))) {
    throw new Error("development só pode usar MongoDB local; conexão externa bloqueada");
  }
}

async function adminOnly(request, reply) {
  if (request.analyticsSession?.role !== "admin") return reply.code(403).send({ error: "Acesso restrito a administradores." });
}

async function mapReadAccess(request, reply) {
  if (request.analyticsSession?.role === "admin") return;
  const acl = await getUserResourceAcl(request.analyticsSession.username, "map");
  if (!acl.canRead) return reply.code(403).send({ error: "Seu perfil não tem permissão para consultar o mapa." });
}

async function mapWriteAccess(request, reply) {
  if (request.analyticsSession?.role === "admin") return;
  const acl = await getUserResourceAcl(request.analyticsSession.username, "map");
  if (!acl.canWrite) return reply.code(403).send({ error: "Seu perfil não tem permissão para editar localizações." });
}

function publicConnection(item) {
  return { id: String(item.id ?? item._id), name: item.name, database: item.database ?? item.database_name, active: Boolean(item.active), source: item.source || "saved", updatedAt: item.updatedAt };
}

function cpuTimes() {
  return os.cpus().reduce((sum, cpu) => {
    const total = Object.values(cpu.times).reduce((a, value) => a + value, 0);
    return { total: sum.total + total, idle: sum.idle + cpu.times.idle };
  }, { total: 0, idle: 0 });
}
let previousCpu = cpuTimes();
function cpuUsagePercent() {
  const current = cpuTimes();
  const total = current.total - previousCpu.total;
  const idle = current.idle - previousCpu.idle;
  previousCpu = current;
  return total > 0 ? Math.round((1 - idle / total) * 1000) / 10 : null;
}

installAuth(app);

app.get("/analytics/api/admin/users", { preHandler: adminOnly }, async () => {
  return await listAppUsers();
});

app.post("/analytics/api/admin/users", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.body?.username || "").trim().toLowerCase();
  const password = String(request.body?.password || "");
  const role = request.body?.role === "admin" ? "admin" : "viewer";
  if (!/^[a-z0-9_-]{3,40}$/.test(username) || password.length < 8 || password.length > 256) return reply.code(400).send({ error: "Informe usuário válido e senha provisória com pelo menos 8 caracteres." });
  const created = await createAppUser({ username, ...passwordFields(password), role, createdBy: request.analyticsSession.username });
  if (!created) return reply.code(409).send({ error: "Este usuário já existe." });
  return reply.code(201).send({ created: true, username });
});

app.patch("/analytics/api/admin/users/:username", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.params.username).toLowerCase();
  const active = request.body?.active === undefined ? undefined : Boolean(request.body.active);
  const role = request.body?.role === "admin" || request.body?.role === "viewer" ? request.body.role : undefined;
  const updated = await updateAppUser(username, { active, role }, request.analyticsSession.username);
  if (!updated.found) return reply.code(404).send({ error: "Usuário não encontrado." });
  if (updated.lastAdmin) return reply.code(400).send({ error: "Não é permitido desativar ou rebaixar o último administrador ativo." });
  if (!updated.active || updated.revoked) revokeSessions(username);
  return { updated: true };
});

app.post("/analytics/api/admin/users/:username/reset-password", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.params.username).toLowerCase();
  const password = String(request.body?.password || "");
  if (password.length < 8 || password.length > 256) return reply.code(400).send({ error: "A senha provisória deve ter pelo menos 8 caracteres." });
  const updated = await resetAppUserPassword(username, passwordFields(password), request.analyticsSession.username);
  if (!updated) return reply.code(404).send({ error: "Usuário não encontrado." });
  revokeSessions(username);
  return { reset: true, mustChangePassword: true };
});

app.get("/analytics/api/admin/acl/map", { preHandler: adminOnly }, async () => ({ users: await getMapAclRows() }));

app.put("/analytics/api/admin/acl/map/:username", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.params.username || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{3,40}$/.test(username)) return reply.code(400).send({ error: "Usuário inválido." });
  const canWrite = Boolean(request.body?.canWrite);
  const canRead = canWrite || Boolean(request.body?.canRead);
  const target = (await listAppUsers()).find(user => user.username === username);
  if (!target) return reply.code(404).send({ error: "Usuário não encontrado." });
  if (target.role === "admin") return reply.code(400).send({ error: "Administradores já têm acesso completo ao mapa." });
  await saveUserResourceAcl(username, "map", { canRead, canWrite }, request.analyticsSession.username);
  return { username, canRead, canWrite };
});

app.get("/analytics/api/system-metrics", async () => {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  let disk = null;
  try { const stat = statfsSync("/"); disk = { totalBytes: stat.blocks * stat.bsize, freeBytes: stat.bfree * stat.bsize }; } catch {}
  return {
    collectedAt: new Date().toISOString(),
    cpuCount: os.cpus().length, cpuUsagePercent: cpuUsagePercent(), loadAverage: os.loadavg(),
    memory: { totalBytes: totalMem, freeBytes: freeMem, usedBytes: totalMem - freeMem }, disk,
    appUptimeSeconds: Math.floor((Date.now() - startedAt) / 1000)
  };
});

app.get("/analytics/api/admin/about", { preHandler: adminOnly }, async () => ({
  application: "GenieACS Analytics", version: "0.9.0-preview", startedAt: new Date(startedAt).toISOString(),
  nodeVersion: process.version, activeDatabase: database.databaseName, runtimeMode: APP_MODE,
  historyStore: "PostgreSQL",
  developmentDataTools: false, accessMode: "read-only queries"
}));

app.get("/analytics/api/admin/settings", { preHandler: adminOnly }, async () => {
  return await getAppSetting("application") || { siteName: "GenieACS Analytics", refreshSeconds: 60, timezone: "America/Sao_Paulo" };
});

app.put("/analytics/api/admin/settings", { preHandler: adminOnly }, async (request, reply) => {
  const refreshSeconds = Number(request.body?.refreshSeconds);
  const siteName = String(request.body?.siteName || "").trim().slice(0, 80);
  const timezone = String(request.body?.timezone || "America/Sao_Paulo").slice(0, 60);
  let validTimezone = true;
  try { new Intl.DateTimeFormat("pt-BR", { timeZone: timezone }).format(); } catch { validTimezone = false; }
  if (!siteName || !Number.isInteger(refreshSeconds) || refreshSeconds < 15 || refreshSeconds > 3600 || !validTimezone) return reply.code(400).send({ error: "Configuração inválida." });
  const value = { siteName, refreshSeconds, timezone };
  await saveAppSetting("application", value, request.analyticsSession.username);
  return value;
});

function normalizeFirmwareRecommendations(input) {
  if (!Array.isArray(input) || input.length > 2000) throw new Error("A lista de recomendações é inválida.");
  const seen = new Set();
  return input.map(item => {
    const manufacturer = String(item?.manufacturer || "").trim().slice(0, 120);
    const model = String(item?.model || "").trim().slice(0, 120);
    const version = String(item?.version || "").trim().slice(0, 120);
    if (!manufacturer || !model || !version) throw new Error("Fabricante, modelo e firmware recomendado são obrigatórios.");
    const key = `${manufacturer.toLocaleLowerCase()}\u0000${model.toLocaleLowerCase()}`;
    if (seen.has(key)) throw new Error("Há mais de uma recomendação para o mesmo fabricante e modelo.");
    seen.add(key);
    return { manufacturer, model, version };
  });
}

app.get("/analytics/api/admin/firmware-recommendations", { preHandler: adminOnly }, async (request, reply) => {
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco PostgreSQL de histórico não configurado." });
    return await getCpeFirmwareInventory(await getAppSetting("firmware_recommendations") || []);
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar a matriz de firmware." });
  }
});

app.put("/analytics/api/admin/firmware-recommendations", { preHandler: adminOnly }, async (request, reply) => {
  let recommendations;
  try { recommendations = normalizeFirmwareRecommendations(request.body?.recommendations); }
  catch (error) { return reply.code(400).send({ error: error.message }); }
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco PostgreSQL de histórico não configurado." });
    await saveAppSetting("firmware_recommendations", recommendations, request.analyticsSession.username);
    return await getCpeFirmwareInventory(recommendations);
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível salvar as recomendações de firmware." });
  }
});

app.get("/analytics/api/admin/connections", { preHandler: adminOnly }, async () => ({
  connections: (await listMongoConnections()).map(publicConnection),
  environmentConfigured: Boolean(process.env.MONGODB_URI), activeDatabase: database.databaseName
}));

app.post("/analytics/api/admin/connections/test", { preHandler: adminOnly }, async (request, reply) => {
  const uri = String(request.body?.uri || "");
  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri) || uri.length > 2048) return reply.code(400).send({ error: "URI MongoDB inválida." });
  try { validateConnectionUri(uri); } catch (error) { return reply.code(403).send({ error: error.message }); }
  const candidate = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics-connection-test" });
  try { await candidate.connect(); await candidate.db(String(request.body?.database || "admin")).command({ ping: 1 }); return { ok: true, message: "Conexão estabelecida." }; }
  catch { return reply.code(503).send({ ok: false, message: "Falha ao conectar. Verifique host, rede, credenciais e acesso ao banco." }); }
  finally { await candidate.close().catch(() => {}); }
});

app.post("/analytics/api/admin/connections", { preHandler: adminOnly }, async (request, reply) => {
  const name = String(request.body?.name || "").trim().slice(0, 80);
  const uri = String(request.body?.uri || "");
  const dbName = String(request.body?.database || "").trim().slice(0, 100);
  if (!name || !dbName || !/^mongodb(?:\+srv)?:\/\//i.test(uri)) return reply.code(400).send({ error: "Nome, database e URI MongoDB são obrigatórios." });
  try { validateConnectionUri(uri); } catch (error) { return reply.code(403).send({ error: error.message }); }
  try {
    const uriEncrypted = encryptValue(uri);
    const item = { id: randomUUID(), name, database: dbName, uriEncrypted, updatedBy: request.analyticsSession.username };
    await insertMongoConnection(item);
    return reply.code(201).send(publicConnection(item));
  } catch (error) { return reply.code(500).send({ error: error.message || "Não foi possível salvar a conexão." }); }
});

app.put("/analytics/api/admin/connections/:id", { preHandler: adminOnly }, async (request, reply) => {
  const id = String(request.params.id || "").trim();
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(id)) return reply.code(400).send({ error: "Identificador inválido." });
  const updates = {};
  if (request.body?.name) updates.name = String(request.body.name).trim().slice(0, 80);
  if (request.body?.database) updates.database = String(request.body.database).trim().slice(0, 100);
  if (request.body?.uri) {
    const uri = String(request.body.uri);
    if (uri.length > 2048 || !/^mongodb(?:\+srv)?:\/\//i.test(uri)) return reply.code(400).send({ error: "URI MongoDB inválida." });
    try { validateConnectionUri(uri); } catch (error) { return reply.code(403).send({ error: error.message }); }
    try { updates.uriEncrypted = encryptValue(uri); } catch (error) { return reply.code(500).send({ error: error.message }); }
  }
  const updated = await updateMongoConnection(id, updates, request.analyticsSession.username);
  return updated ? { updated: true } : reply.code(404).send({ error: "Conexão não encontrada." });
});

app.post("/analytics/api/admin/connections/:id/activate", { preHandler: adminOnly }, async (request, reply) => {
  const id = String(request.params.id || "").trim();
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(id)) return reply.code(400).send({ error: "Identificador inválido." });
  const item = await getMongoConnection(id);
  if (!item) return reply.code(404).send({ error: "Conexão não encontrada." });
  let uri;
  try { uri = decryptValue(item.uri_encrypted); } catch { return reply.code(500).send({ error: "Não foi possível descriptografar a conexão; revise ANALYTICS_CONFIG_KEY." }); }
  try { validateConnectionUri(uri); } catch (error) { return reply.code(403).send({ error: error.message }); }
  const nextClient = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics" });
  try { await nextClient.connect(); await nextClient.db(item.database_name).command({ ping: 1 }); }
  catch { await nextClient.close().catch(() => {}); return reply.code(503).send({ error: "A conexão não passou no teste e não foi ativada." }); }
  await activateMongoConnection(id);
  const previousClient = activeOperationalClient;
  activeOperationalClient = nextClient;
  database = nextClient.db(item.database_name);
  if (previousClient && previousClient !== client) await previousClient.close().catch(() => {});
  return { active: true, database: item.database_name };
});

app.delete("/analytics/api/admin/connections/:id", { preHandler: adminOnly }, async (request, reply) => {
  const id = String(request.params.id || "").trim();
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(id)) return reply.code(400).send({ error: "Identificador inválido." });
  const item = await getMongoConnection(id);
  if (!item) return reply.code(404).send({ error: "Conexão não encontrada." });
  if (item.active) return reply.code(400).send({ error: "Ative outra conexão antes de excluir esta." });
  if (item.source === "environment") return reply.code(400).send({ error: "Conexões definidas no ambiente não podem ser excluídas por aqui." });
  await deleteMongoConnection(id);
  return { deleted: true };
});

app.get("/analytics/api/health", async (request, reply) => {
  try {
    await database.command({ ping: 1 });
    await pingHistoryStore();

    return {
      status: "ok",
      database: "connected",
      history: "postgresql-connected",
      timestamp: new Date().toISOString()
    };
  } catch {
    reply.code(503);
    return {
      status: "error",
      database: "unavailable",
      history: "unavailable"
    };
  }
});

app.get("/analytics/api/settings", async () => {
  return await getAppSetting("application") || { siteName: "GenieACS Analytics", refreshSeconds: 60, timezone: "America/Sao_Paulo" };
});

app.get("/analytics/api/overview", async (request, reply) => {
  try {
    const [devices, tasks, faults, virtualParameters] =
      await Promise.all([
        database.collection("devices").countDocuments({}),
        database.collection("tasks").countDocuments({}),
        database.collection("faults").countDocuments({}),
        database.collection("virtualParameters").countDocuments({})
      ]);

    return {
      generatedAt: new Date().toISOString(),
      inventory: {
        devices,
        tasks,
        faults,
        virtualParameters
      }
    };
  } catch (error) {
    request.log.error(error);
    reply.code(503);
    return { error: "Não foi possível consultar o inventário" };
  }
});

app.get("/analytics/api/cpes/lifecycle-summary", async (request, reply) => {
  try {
    return { ...await getCpeLifecycleSummary(), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar o resumo de ciclo de vida." });
  }
});

app.get("/analytics/api/cpes/stability-summary", async (request, reply) => {
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco PostgreSQL de histórico não configurado." });
    return { ...await getCpeStabilitySummary(), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível calcular a estabilidade do parque." });
  }
});

app.get("/analytics/api/cpes/wifi-summary", async (request, reply) => {
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco PostgreSQL de histórico não configurado." });
    return { ...await getCpeWifiSummary(), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível calcular a qualidade global do Wi-Fi." });
  }
});

app.get("/analytics/api/cpes/firmware-compliance", async (request, reply) => {
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco PostgreSQL de histórico não configurado." });
    return { ...await getCpeFirmwareInventory(await getAppSetting("firmware_recommendations") || []), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível calcular a conformidade de firmware." });
  }
});

const inventoryListConfig = {
  devices: {
    collection: "devices",
    projection: {
      _id: 1, _lastInform: 1,
      "_deviceId._Manufacturer": 1, "_deviceId._ProductClass": 1, "_deviceId._SerialNumber": 1,
      "InternetGatewayDevice.DeviceInfo.Manufacturer._value": 1,
      "InternetGatewayDevice.DeviceInfo.ProductClass._value": 1,
      "InternetGatewayDevice.DeviceInfo.SerialNumber._value": 1,
      "InternetGatewayDevice.DeviceInfo.SoftwareVersion._value": 1,
      "InternetGatewayDevice.DeviceInfo.HardwareVersion._value": 1,
      "Device.DeviceInfo.Manufacturer._value": 1,
      "Device.DeviceInfo.ProductClass._value": 1,
      "Device.DeviceInfo.SoftwareVersion._value": 1,
      "Device.DeviceInfo.HardwareVersion._value": 1,
      "Device.DeviceInfo.SerialNumber._value": 1,
      "Device.DeviceInfo.MACAddress._value": 1,
      "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.MACAddress._value": 1,
      "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.MACAddress._value": 1,
      "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username._value": 1,
      "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress._value": 1,
      "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress._value": 1,
      "Device.Ethernet.Interface.1.MACAddress._value": 1
    },
    searchFields: ["_id", "_deviceId._SerialNumber", "_deviceId._Manufacturer", "_deviceId._ProductClass"],
    sort: { _lastInform: -1, _id: 1 }
  },
  tasks: {
    collection: "tasks",
    projection: { _id: 1, name: 1, device: 1, timestamp: 1, expiry: 1 },
    searchFields: ["_id", "name", "device"],
    sort: { timestamp: -1, _id: -1 }
  },
  faults: {
    collection: "faults",
    projection: { _id: 1, device: 1, channel: 1, timestamp: 1, code: 1, message: 1, retries: 1 },
    searchFields: ["_id", "device", "channel", "code", "message"],
    sort: { timestamp: -1, _id: -1 }
  },
  virtualParameters: {
    collection: "virtualParameters",
    projection: { _id: 1 },
    searchFields: ["_id"],
    sort: { _id: 1 }
  }
};

const REPORT_CATALOG = {
  devices: {
    label: "CPEs",
    fields: ["id", "title", "manufacturer", "model", "firmware", "hardware", "mac", "login", "wanIp", "lastInform"],
    searchFields: ["_id", "_deviceId._SerialNumber", "_deviceId._Manufacturer", "_deviceId._ProductClass"],
    projection: inventoryListConfig.devices.projection,
    sort: { _lastInform: -1, _id: 1 },
    uniqueSerial: true
  },
  tasks: { label: "Tasks", fields: ["id", "title", "subtitle", "meta"], searchFields: inventoryListConfig.tasks.searchFields, projection: inventoryListConfig.tasks.projection, sort: inventoryListConfig.tasks.sort },
  faults: { label: "Faults", fields: ["id", "title", "subtitle", "meta"], searchFields: inventoryListConfig.faults.searchFields, projection: inventoryListConfig.faults.projection, sort: inventoryListConfig.faults.sort },
  virtualParameters: { label: "Virtual Parameters", fields: ["id", "title"], searchFields: inventoryListConfig.virtualParameters.searchFields, projection: inventoryListConfig.virtualParameters.projection, sort: inventoryListConfig.virtualParameters.sort }
};

const REPORT_FIELD_LABELS = {
  id: "Identificador", title: "Nome / resumo", manufacturer: "Fabricante", model: "Modelo", firmware: "Firmware",
  hardware: "Hardware", mac: "MAC reportado", login: "Login PPPoE", wanIp: "IP WAN", lastInform: "Último Inform",
  subtitle: "Dispositivo / canal", meta: "Detalhes", count: "Quantidade"
};

function normalizeReportDefinition(input) {
  const dataset = String(input?.dataset || "");
  const catalog = REPORT_CATALOG[dataset];
  if (!catalog) throw new Error("Selecione um conjunto permitido do inventário.");
  const fields = [...new Set(Array.isArray(input?.fields) ? input.fields.map(String) : [])].filter(field => catalog.fields.includes(field));
  if (!fields.length || fields.length > 10) throw new Error("Selecione de 1 a 10 campos disponíveis para este conjunto.");
  const sortBy = catalog.fields.includes(String(input?.sortBy || "")) ? String(input.sortBy) : fields[0];
  const groupBy = catalog.fields.includes(String(input?.groupBy || "")) ? String(input.groupBy) : "";
  const limit = Math.min(1000, Math.max(1, Number.parseInt(String(input?.limit || 200), 10) || 200));
  const filters = {
    search: String(input?.filters?.search || "").trim().slice(0, 80),
    manufacturer: dataset === "devices" ? String(input?.filters?.manufacturer || "").trim().slice(0, 120) : "",
    model: dataset === "devices" ? String(input?.filters?.model || "").trim().slice(0, 120) : "",
    lastInformDays: dataset === "devices" && input?.filters?.lastInformDays ? Math.min(3650, Math.max(1, Number.parseInt(String(input.filters.lastInformDays), 10) || 1)) : null
  };
  return { dataset, fields, filters, sortBy, direction: input?.direction === "asc" ? "asc" : "desc", groupBy, limit };
}

function reportMongoFilter(definition, catalog) {
  const parts = [];
  if (definition.filters.search) {
    const escaped = definition.filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    parts.push({ $or: catalog.searchFields.map(field => ({ [field]: { $regex: escaped, $options: "i" } })) });
  }
  if (definition.dataset === "devices") {
    if (definition.filters.manufacturer) parts.push({ $or: ["_deviceId._Manufacturer", "InternetGatewayDevice.DeviceInfo.Manufacturer._value", "Device.DeviceInfo.Manufacturer._value"].map(field => ({ [field]: definition.filters.manufacturer })) });
    if (definition.filters.model) parts.push({ $or: ["_deviceId._ProductClass", "InternetGatewayDevice.DeviceInfo.ProductClass._value", "Device.DeviceInfo.ProductClass._value"].map(field => ({ [field]: definition.filters.model })) });
    if (definition.filters.lastInformDays) parts.push({ _lastInform: { $gte: new Date(Date.now() - definition.filters.lastInformDays * 86400000) } });
  }
  const base = parts.length > 1 ? { $and: parts } : parts[0] || {};
  if (!catalog.uniqueSerial) return base;
  const serial = { "_deviceId._SerialNumber": { $type: "string", $ne: "" } };
  return Object.keys(base).length ? { $and: [base, serial] } : serial;
}

async function queryReportRows(definition, maxRows = definition.limit) {
  const catalog = REPORT_CATALOG[definition.dataset];
  const config = inventoryListConfig[definition.dataset];
  const filter = reportMongoFilter(definition, catalog);
  let documents;
  if (catalog.uniqueSerial) {
    documents = await database.collection(config.collection).aggregate([
      { $match: filter }, { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
      { $match: { count: 1 } }, { $sort: { "device._lastInform": -1, _id: 1 } }, { $limit: maxRows },
      { $replaceRoot: { newRoot: "$device" } }, { $project: catalog.projection }
    ], { maxTimeMS: 15000 }).toArray();
  } else {
    documents = await database.collection(config.collection).find(filter, { projection: catalog.projection, maxTimeMS: 15000 }).sort(catalog.sort).limit(maxRows).toArray();
  }
  const rows = documents.map(document => inventoryListRow(definition.dataset, document));
  const direction = definition.direction === "asc" ? 1 : -1;
  rows.sort((a, b) => String(a[definition.sortBy] ?? "").localeCompare(String(b[definition.sortBy] ?? ""), "pt-BR", { numeric: true }) * direction);
  let output = rows.map(row => Object.fromEntries(definition.fields.map(field => [field, row[field] ?? ""])));
  let columns = definition.fields;
  if (definition.groupBy) {
    const grouped = new Map();
    for (const row of output) {
      const value = row[definition.groupBy] ?? "";
      const key = String(value);
      grouped.set(key, { [definition.groupBy]: value, count: (grouped.get(key)?.count || 0) + 1 });
    }
    output = [...grouped.values()].sort((a, b) => String(a[definition.groupBy]).localeCompare(String(b[definition.groupBy]), "pt-BR", { numeric: true }) * direction);
    columns = [definition.groupBy, "count"];
  }
  return { rows: output, columns, truncated: documents.length >= maxRows };
}

function reportCsvValue(value) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

app.get("/analytics/api/reports/catalog", async () => ({
  source: "MongoDB GenieACS · read-only",
  generatedAt: new Date().toISOString(),
  datasets: Object.entries(REPORT_CATALOG).map(([id, value]) => ({ id, label: value.label, fields: value.fields.map(field => ({ id: field, label: REPORT_FIELD_LABELS[field] || field })) }))
}));

app.get("/analytics/api/reports", async request => ({ items: await listSavedReports(request.analyticsSession.username) }));

app.post("/analytics/api/reports/preview", async (request, reply) => {
  let definition;
  try { definition = normalizeReportDefinition(request.body); }
  catch (error) { return reply.code(400).send({ error: error.message }); }
  try {
    const result = await queryReportRows(definition);
    return { ...result, definition, source: "MongoDB GenieACS · read-only", generatedAt: new Date().toISOString(), fieldLabels: REPORT_FIELD_LABELS };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "A consulta excedeu o limite ou não pôde ser executada no inventário." });
  }
});

app.post("/analytics/api/reports", async (request, reply) => {
  const name = String(request.body?.name || "").trim().slice(0, 80);
  if (!name) return reply.code(400).send({ error: "Informe um nome para salvar o relatório." });
  try {
    const definition = normalizeReportDefinition(request.body?.definition);
    const report = await saveReport({ id: randomUUID(), username: request.analyticsSession.username, name, definition });
    return reply.code(201).send({ item: report });
  } catch (error) {
    return reply.code(400).send({ error: error.message || "Não foi possível salvar o relatório." });
  }
});

app.delete("/analytics/api/reports/:id", async (request, reply) => {
  if (!await deleteSavedReport(String(request.params.id).slice(0, 64), request.analyticsSession.username)) return reply.code(404).send({ error: "Relatório salvo não encontrado." });
  return { deleted: true };
});

app.post("/analytics/api/reports/export.csv", async (request, reply) => {
  let definition;
  try { definition = normalizeReportDefinition(request.body); }
  catch (error) { return reply.code(400).send({ error: error.message }); }
  try {
    const result = await queryReportRows(definition, Math.min(5000, definition.limit));
    const header = result.columns.map(field => REPORT_FIELD_LABELS[field] || field);
    const lines = [header, ...result.rows.map(row => result.columns.map(field => row[field]))].map(row => row.map(reportCsvValue).join(","));
    reply.header("Content-Type", "text/csv; charset=utf-8").header("Content-Disposition", `attachment; filename=genieacs-${definition.dataset}-${new Date().toISOString().slice(0, 10)}.csv`);
    return `\uFEFF${lines.join("\r\n")}`;
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível gerar o CSV dentro do limite da consulta." });
  }
});

function inventoryListRow(kind, document) {
  const value = (path) => path.split(".").reduce((item, key) => item?.[key], document);
  const id = String(document._id ?? "");
  const date = (input) => {
    if (!input) return "";
    const parsed = new Date(input);
    return Number.isNaN(parsed.getTime()) ? String(input) : parsed.toISOString();
  };

  if (kind === "devices") {
    const manufacturer = value("_deviceId._Manufacturer") || value("InternetGatewayDevice.DeviceInfo.Manufacturer._value") || value("Device.DeviceInfo.Manufacturer._value") || "Fabricante não informado";
    const model = value("_deviceId._ProductClass") || value("InternetGatewayDevice.DeviceInfo.ProductClass._value") || value("Device.DeviceInfo.ProductClass._value") || "Modelo não informado";
    const firmware = value("InternetGatewayDevice.DeviceInfo.SoftwareVersion._value") || value("Device.DeviceInfo.SoftwareVersion._value") || "Firmware não informado";
    const serial = value("_deviceId._SerialNumber") || value("InternetGatewayDevice.DeviceInfo.SerialNumber._value") || value("Device.DeviceInfo.SerialNumber._value");
    const hardware = value("InternetGatewayDevice.DeviceInfo.HardwareVersion._value") || value("Device.DeviceInfo.HardwareVersion._value");
    const mac = value("Device.DeviceInfo.MACAddress._value") || value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.MACAddress._value") || value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.MACAddress._value") || value("Device.Ethernet.Interface.1.MACAddress._value");
    const wanIp = value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress._value") || value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress._value") || "";
    const login = value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username._value") || "";
    return { id: serial || id, name: serial || id, title: serial || id, subtitle: `${manufacturer} · ${model}`, meta: `${firmware} · Último inform: ${date(document._lastInform) || "não informado"}`, manufacturer, model, serial: serial || "", firmware, hardware: hardware || "", mac: mac || "", wanIp, login, lastInform: date(document._lastInform) };
  }
  if (kind === "tasks") {
    return { id, title: document.name || "Task sem tipo", subtitle: `CPE: ${document.device || "não informada"}`, meta: `Criada: ${date(document.timestamp) || "data não informada"}${document.expiry ? ` · Expira: ${date(document.expiry)}` : ""}` };
  }
  if (kind === "faults") {
    const summary = document.message || document.code || "Fault sem descrição";
    return { id, title: String(summary).slice(0, 180), subtitle: `CPE: ${document.device || "não informada"} · Canal: ${document.channel || "não informado"}`, meta: `Código: ${document.code || "não informado"} · ${date(document.timestamp) || "data não informada"}${document.retries == null ? "" : ` · Tentativas: ${document.retries}`}` };
  }
  return { id, title: id, subtitle: "Parâmetro virtual", meta: "Script omitido da lista" };
}

function leafValues(document) {
  const result = [];
  const stack = [{ value: document, path: "", depth: 0 }];
  let visited = 0;
  while (stack.length && visited < 50000) {
    const current = stack.pop();
    visited++;
    if (!current.value || typeof current.value !== "object" || current.depth > 24) continue;
    for (const [key, value] of Object.entries(current.value)) {
      const path = current.path ? `${current.path}.${key}` : key;
      if (key === "_value") result.push({ path: current.path, value, timestamp: current.value._timestamp || null });
      else if (value && typeof value === "object") stack.push({ value, path, depth: current.depth + 1 });
    }
  }
  return result;
}

function numericMetric(entries, pattern) {
  for (const entry of entries) {
    if (!pattern.test(entry.path)) continue;
    if (entry.value == null || String(entry.value).trim() === "") continue;
    const value = Number(entry.value);
    if (Number.isFinite(value) && value >= 0 && value <= 100) {
      const parsedTimestamp = entry.timestamp ? new Date(entry.timestamp) : null;
      return { path: entry.path, value, timestamp: parsedTimestamp && !Number.isNaN(parsedTimestamp.getTime()) ? parsedTimestamp.toISOString() : null };
    }
  }
  return null;
}

const CPU_PARAMETER_PATHS = [
  "Device.DeviceInfo.ProcessStatus.CPUUsage",
  "InternetGatewayDevice.DeviceInfo.ProcessStatus.CPUUsage",
  "Device.DeviceInfo.ProcessStatus.CPUUsagePercentage",
  "InternetGatewayDevice.DeviceInfo.ProcessStatus.CPUUsagePercentage",
  "Device.DeviceInfo.ProcessStatus.CPUUtilization",
  "InternetGatewayDevice.DeviceInfo.ProcessStatus.CPUUtilization",
  "Device.DeviceInfo.CPUUsage",
  "InternetGatewayDevice.DeviceInfo.CPUUsage",
  "Device.DeviceInfo.ProcessorLoad",
  "InternetGatewayDevice.DeviceInfo.ProcessorLoad",
  "Device.DeviceInfo.ProcessorUsage",
  "InternetGatewayDevice.DeviceInfo.ProcessorUsage"
];

const CPE_SAFE_PARAMETER_PATHS = new Set([
  ...uptimePaths,
  "InternetGatewayDevice.DeviceInfo.Manufacturer","InternetGatewayDevice.DeviceInfo.ProductClass","InternetGatewayDevice.DeviceInfo.SerialNumber","InternetGatewayDevice.DeviceInfo.SoftwareVersion","InternetGatewayDevice.DeviceInfo.HardwareVersion",
  "Device.DeviceInfo.Manufacturer","Device.DeviceInfo.ProductClass","Device.DeviceInfo.SerialNumber","Device.DeviceInfo.SoftwareVersion","Device.DeviceInfo.HardwareVersion","Device.DeviceInfo.MACAddress",
  ...CPU_PARAMETER_PATHS,
  "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.MACAddress","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.DNSServers","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.DNSServer1","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.DNSServer2",
  "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.MACAddress","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ConnectionStatus","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.DNSServers","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.DNSServer1","InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.DNSServer2",
  "Device.PPP.Interface.1.Username","Device.PPP.Interface.1.ConnectionStatus","Device.PPP.Interface.1.IPCP.IPCPAddress","Device.PPP.Interface.1.LowerLayers",
  "Device.IP.Interface.1.Name","Device.IP.Interface.1.Type","Device.IP.Interface.1.Status","Device.IP.Interface.1.LowerLayers","Device.IP.Interface.1.IPv4Address.1.IPAddress","Device.IP.Interface.1.IPv6Address.1.IPAddress",
  "Device.Ethernet.Interface.1.Name","Device.Ethernet.Interface.1.MACAddress","Device.Ethernet.Interface.1.Status","Device.Ethernet.Interface.1.LowerLayers",
  "Device.DeviceInfo.ProcessStatus.CPUUsage","InternetGatewayDevice.DeviceInfo.ProcessStatus.CPUUsage"
]);
for (let index = 1; index <= 8; index++) {
  const igdWan = `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${index}`;
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANIPConnection.1.ExternalIPAddress`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANIPConnection.1.MACAddress`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANIPConnection.1.DNSServers`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANIPConnection.1.DNSServer1`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANIPConnection.1.DNSServer2`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANPPPConnection.1.ExternalIPAddress`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANPPPConnection.1.MACAddress`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANPPPConnection.1.Username`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANPPPConnection.1.ConnectionStatus`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANPPPConnection.1.DNSServers`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANPPPConnection.1.DNSServer1`);
  CPE_SAFE_PARAMETER_PATHS.add(`${igdWan}.WANPPPConnection.1.DNSServer2`);
  const tr181Interface = `Device.IP.Interface.${index}`;
  for (const field of ["Name","Type","Status","LowerLayers"]) CPE_SAFE_PARAMETER_PATHS.add(`${tr181Interface}.${field}`);
  for (let address = 1; address <= 4; address++) {
    CPE_SAFE_PARAMETER_PATHS.add(`${tr181Interface}.IPv4Address.${address}.IPAddress`);
    CPE_SAFE_PARAMETER_PATHS.add(`${tr181Interface}.IPv6Address.${address}.IPAddress`);
  }
  const ppp = `Device.PPP.Interface.${index}`;
  for (const field of ["Username","ConnectionStatus","IPCP.IPCPAddress","LowerLayers"]) CPE_SAFE_PARAMETER_PATHS.add(`${ppp}.${field}`);
  const eth = `Device.Ethernet.Interface.${index}`;
  for (const field of ["Name","MACAddress","Status","LowerLayers"]) CPE_SAFE_PARAMETER_PATHS.add(`${eth}.${field}`);
  const dns = `Device.DNS.Client.Server.${index}`;
  for (const field of ["DNSServer","Type","Interface","Enable","Status"]) CPE_SAFE_PARAMETER_PATHS.add(`${dns}.${field}`);
  const host = `Device.Hosts.Host.${index}`;
  for (const field of ["IPAddress","PhysAddress","HostName","Active","InterfaceType","LeaseTime"]) CPE_SAFE_PARAMETER_PATHS.add(`${host}.${field}`);
  const dhcpClient = `Device.DHCPv4.Server.Pool.1.Client.${index}`;
  for (const field of ["IPAddress","Chaddr","Hostname","Active","LeaseTimeRemaining"]) CPE_SAFE_PARAMETER_PATHS.add(`${dhcpClient}.${field}`);
  for (let radio = 1; radio <= 4; radio++) {
    const ap = `Device.WiFi.AccessPoint.${radio}.AssociatedDevice.${index}`;
    for (const field of ["MACAddress","IPAddress","SignalStrength","X_RSSI","LastDataDownlinkRate","LastDataUplinkRate","Active","AuthenticationState"]) CPE_SAFE_PARAMETER_PATHS.add(`${ap}.${field}`);
    const wlan = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${radio}.AssociatedDevice.${index}`;
    for (const field of ["MACAddress","IPAddress","SignalStrength","X_RSSI","LastDataDownlinkRate","LastDataUplinkRate","Active","AuthenticationState"]) CPE_SAFE_PARAMETER_PATHS.add(`${wlan}.${field}`);
  }
}
for (let i = 1; i <= 4; i++) {
  const radio = `Device.WiFi.Radio.${i}`;
  for (const field of ["Enable","Status","Channel","AutoChannelEnable","OperatingChannelBandwidth","CurrentOperatingChannelBandwidth","TransmitPower","Standards","PossibleChannels","ChannelsInUse"]) CPE_SAFE_PARAMETER_PATHS.add(`${radio}.${field}`);
  const wlan = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${i}`;
  for (const field of ["Channel","AutoChannelEnable","ChannelsInUse","SSID","BSSID","BeaconType","BasicEncryptionModes","BasicAuthenticationMode"]) CPE_SAFE_PARAMETER_PATHS.add(`${wlan}.${field}`);
}
for (let i = 1; i <= 64; i++) {
  const result = `Device.WiFi.NeighboringWiFiDiagnostic.Result.${i}`;
  for (const field of ["SSID","BSSID","Channel","SignalStrength","OperatingChannelBandwidth","BeaconPeriod","Noise"]) CPE_SAFE_PARAMETER_PATHS.add(`${result}.${field}`);
}
for (let index = 1; index <= 64; index++) {
  const tr181Host = `Device.Hosts.Host.${index}`;
  const igdHost = `InternetGatewayDevice.LANDevice.1.Hosts.Host.${index}`;
  for (const field of ["IPAddress","PhysAddress","HostName","Active","InterfaceType","LeaseTime"]) {
    CPE_SAFE_PARAMETER_PATHS.add(`${tr181Host}.${field}`);
    CPE_SAFE_PARAMETER_PATHS.add(`${igdHost}.${field}`);
  }
  const dhcpClient = `Device.DHCPv4.Server.Pool.1.Client.${index}`;
  for (const field of ["IPAddress","Chaddr","Hostname","Active","LeaseTimeRemaining"]) CPE_SAFE_PARAMETER_PATHS.add(`${dhcpClient}.${field}`);
}
for (let ap = 1; ap <= 4; ap++) {
  CPE_SAFE_PARAMETER_PATHS.add(`Device.WiFi.AccessPoint.${ap}.SSIDReference`);
  CPE_SAFE_PARAMETER_PATHS.add(`Device.WiFi.AccessPoint.${ap}.Enable`);
  CPE_SAFE_PARAMETER_PATHS.add(`Device.WiFi.AccessPoint.${ap}.Status`);
  CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.WLANConfiguration.${ap}.SSID`);
  CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.WLANConfiguration.${ap}.BSSID`);
  CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.WLANConfiguration.${ap}.Enable`);
  CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.WLANConfiguration.${ap}.Status`);
  CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.WLANConfiguration.${ap}.Channel`);
  for (let client = 1; client <= 16; client++) {
    const tr181Client = `Device.WiFi.AccessPoint.${ap}.AssociatedDevice.${client}`;
    const igdClient = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${ap}.AssociatedDevice.${client}`;
    for (const field of ["MACAddress","IPAddress","SignalStrength","X_RSSI","LastDataDownlinkRate","LastDataUplinkRate","Active","AuthenticationState"]) {
      CPE_SAFE_PARAMETER_PATHS.add(`${tr181Client}.${field}`);
      CPE_SAFE_PARAMETER_PATHS.add(`${igdClient}.${field}`);
    }
  }
}

const CPE_DETAIL_PROJECTION = { _id: 1, _lastInform: 1, "_deviceId._Manufacturer": 1, "_deviceId._ProductClass": 1, "_deviceId._SerialNumber": 1, "_deviceId._OUI": 1 };
for (const path of CPE_SAFE_PARAMETER_PATHS) CPE_DETAIL_PROJECTION[`${path}._value`] = 1;
for (const path of CPU_PARAMETER_PATHS) CPE_DETAIL_PROJECTION[`${path}._timestamp`] = 1;

function safeCpeDetails(document) {
  const values = leafValues(document).filter(item => CPE_SAFE_PARAMETER_PATHS.has(item.path));
  const find = (pattern) => values.find(item => pattern.test(item.path))?.value ?? null;
  const cpu = numericMetric(values, /(?:^|\.)(?:CPUUsage|CPUUsagePercentage|CPUUtilization|ProcessorLoad|ProcessorUsage)(?:\.|$)/i);
  const serial = document._deviceId?._SerialNumber || find(/(?:^|\.)(?:SerialNumber|Serial)(?:\.|$)/i);
  const manufacturer = document._deviceId?._Manufacturer || find(/(?:^|\.)(?:Manufacturer)(?:\.|$)/i);
  const model = document._deviceId?._ProductClass || find(/(?:^|\.)(?:ProductClass|ModelName)(?:\.|$)/i);
  const firmware = find(/(?:^|\.)(?:SoftwareVersion|FirmwareVersion)(?:\.|$)/i);
  const hardware = find(/(?:^|\.)(?:HardwareVersion)(?:\.|$)/i);
  const loginEntry = values.find(item => /(?:^|\.)(?:Username)(?:\.|$)/i.test(item.path) && String(item.value || "").trim());
  const pppIpEntry = values.find(item => /(?:ExternalIPAddress|IPCPAddress)$/i.test(item.path) && String(item.value || "").trim());
  let wanIp = values.find(item => /WAN(?:IP|PPP)Connection\.\d+\.ExternalIPAddress$/i.test(item.path) && String(item.value || "").trim())?.value || pppIpEntry?.value || null;
  if (!wanIp) {
    for (let index = 1; index <= 8; index++) {
      const name = values.find(item => item.path === `Device.IP.Interface.${index}.Name`)?.value;
      const lowerLayers = values.find(item => item.path === `Device.IP.Interface.${index}.LowerLayers`)?.value;
      if (!/wan/i.test(String(name || "")) && !/Device\.PPP\.Interface\./i.test(String(lowerLayers || ""))) continue;
      wanIp = values.find(item => item.path.startsWith(`Device.IP.Interface.${index}.IPv4Address.`) && item.path.endsWith(".IPAddress"))?.value || null;
      if (wanIp) break;
    }
  }
  const macEntry = values.find(item => /(?:^|\.)(?:MACAddress|PhysAddress)$/i.test(item.path) && !/AssociatedDevice|Hosts\.Host/.test(item.path));
  const dnsValues = values.filter(item => /(?:DNSServer\d*|\.DNSServer|\.DNSServers)$/i.test(item.path) && String(item.value || "").trim());
  const safeFields = {
    "Identity.Manufacturer": manufacturer || "",
    "Identity.Model": model || "",
    "Identity.SerialNumber": serial || "",
    "Identity.Firmware": firmware || "",
    "Identity.Hardware": hardware || "",
    "Identity.MAC": macEntry?.value || "",
    "WAN.ExternalIPAddress": wanIp || ""
  };
  if (loginEntry) safeFields["Identity.Login"] = String(loginEntry.value).trim();
  for (const item of values) {
    const category = /DNSServer/i.test(item.path) ? "DNS" : /AssociatedDevice/i.test(item.path) ? "WiFi" : /Hosts\.Host|DHCPv4\.Server\.Pool/i.test(item.path) ? "Hosts" : /WANIPConnection|WANPPPConnection|PPP\.Interface|IP\.Interface/i.test(item.path) ? "WAN" : "CPE";
    const scalar = typeof item.value === "string" || typeof item.value === "number" || typeof item.value === "boolean";
    if (scalar) safeFields[`${category}.${item.path}`] = item.value;
  }
  for (const item of dnsValues) safeFields[`DNS.${item.path}`] = item.value;
  const wifiClients = normalizeWifiClients(safeFields);
  const neighbors = normalizeNeighbors(safeFields);
  const wifiChannels = normalizeWifiChannels(safeFields);
  const wifiSiteSurvey = normalizeSiteSurvey(safeFields);
  return {
    id: serial || null, genieacsId: String(document._id),
    manufacturer, model, serial,
    firmware, hardware,
    mac: macEntry?.value || null,
    login: loginEntry ? { type: /WANPPPConnection|PPP\.Interface/i.test(loginEntry.path) ? "pppoe" : "unknown", value: String(loginEntry.value).trim(), path: loginEntry.path } : null,
    wanIp,
    dns: dnsValues.map(item => ({ path: item.path, value: item.value })),
    ...readUptime(values),
    lastInform: document._lastInform ? new Date(document._lastInform).toISOString() : null,
    cpu, fields: safeFields, wifiClients, neighbors, wifiChannels, wifiSiteSurvey
  };
}

function normalizeWifiChannels(fields) {
  const channels = new Map();
  for (const [path, value] of Object.entries(fields)) {
    const radioMatch = path.match(/^CPE\.Device\.WiFi\.Radio\.(\d+)\.(Channel|OperatingChannelBandwidth|AutoChannelEnable)$/);
    if (radioMatch) {
      const [, index, field] = radioMatch;
      if (!channels.has(index)) channels.set(index, { radioIndex: parseInt(index, 10), channel: 0, bandwidth: null, isAuto: null, isDfs: false });
      const item = channels.get(index);
      if (field === "Channel") item.channel = /^\d+$/.test(String(value).trim()) ? Number(value) : 0;
      if (field === "OperatingChannelBandwidth") item.bandwidth = parseInt(String(value).replace(/\D/g, ""), 10);
      if (field === "AutoChannelEnable") item.isAuto = value === true || value === 1 || ["1", "true", "enabled"].includes(String(value).toLowerCase());
      if (item.channel >= 52 && item.channel <= 144) item.isDfs = true;
    }
    const igdMatch = path.match(/^CPE\.InternetGatewayDevice\.LANDevice\.1\.WLANConfiguration\.(\d+)\.(Channel|AutoChannelEnable)$/);
    if (igdMatch) {
      const [, index, field] = igdMatch;
      if (!channels.has("igd" + index)) channels.set("igd" + index, { radioIndex: 100 + parseInt(index, 10), channel: 0, bandwidth: null, isAuto: null, isDfs: false });
      const item = channels.get("igd" + index);
      if (field === "Channel") item.channel = /^\d+$/.test(String(value).trim()) ? Number(value) : 0;
      if (field === "AutoChannelEnable") item.isAuto = value === true || value === 1 || ["1", "true", "enabled"].includes(String(value).toLowerCase());
    }
  }
  return [...channels.values()].filter(item => Number.isSafeInteger(item.channel) && item.channel > 0);
}

function normalizeSiteSurvey(fields) {
  const samples = new Map();
  for (const [path, value] of Object.entries(fields)) {
    const match = path.match(/^CPE\.Device\.WiFi\.NeighboringWiFiDiagnostic\.Result\.(\d+)\.(SSID|BSSID|Channel|SignalStrength|OperatingChannelBandwidth)$/);
    if (!match) continue;
    const [, index, field] = match;
    if (!samples.has(index)) samples.set(index, { ssid: "", bssid: "", channel: 0, rssi: 0, bandwidth: null });
    const item = samples.get(index);
    if (field === "SSID") item.ssid = String(value);
    if (field === "BSSID") item.bssid = typeof value === "string" ? value.trim() : "";
    if (field === "Channel") item.channel = /^\d+$/.test(String(value).trim()) ? Number(value) : 0;
    if (field === "SignalStrength") item.rssi = parseInt(value, 10);
    if (field === "OperatingChannelBandwidth") item.bandwidth = parseInt(String(value).replace(/\D/g, ""), 10);
  }
  return [...samples.values()].filter(item => item.bssid && Number.isSafeInteger(item.channel) && item.channel > 0);
}

function normalizeNeighbors(fields) {
  const neighbors = new Map();
  for (const [path, value] of Object.entries(fields)) {
    const match = path.match(/^Hosts\.(.*(?:Hosts\.Host|DHCPv4\.Server\.Pool\.\d+\.Client)\.(\d+)\.(PhysAddress|MACAddress|Chaddr|IPAddress|HostName|Hostname|InterfaceType))$/);
    if (!match) continue;
    const [, fullPath, index, field] = match;
    const source = fullPath.startsWith("Device.") ? "tr181_hosts" : fullPath.startsWith("InternetGatewayDevice.") ? "tr098_hosts" : "dhcp_client";
    const key = `${source}:${index}`;
    if (!neighbors.has(key)) neighbors.set(key, { source, mac: "", ip: null, hostname: null, interfaceType: null });
    const item = neighbors.get(key);
    if (["PhysAddress","MACAddress","Chaddr"].includes(field)) item.mac = String(value);
    if (field === "IPAddress") item.ip = String(value);
    if (["HostName","Hostname"].includes(field)) item.hostname = String(value);
    if (field === "InterfaceType") item.interfaceType = String(value);
  }
  return [...neighbors.values()].filter(item => item.mac);
}

async function collectCpeCpuSnapshots() {
  if (!historyAvailable()) return;
  const staleAfterMs = cpuSampleIntervalMs() * 2;
  const { summary: { missing: missingSerial, groups: duplicateCount }, duplicates: duplicateSerials } = await scanSerials(database, app.log);
  const cursor = database.collection("devices").find({ "_deviceId._SerialNumber": { $type: "string", $ne: "" } }, { projection: { ...CPE_DETAIL_PROJECTION, ...trafficProjection } })
    .sort({ _id: 1 }).batchSize(200).maxTimeMS(120000);
  let scanned = 0, sampled = 0, snapshots = 0, skippedSerial = 0;
  const seenSns = new Set();
  for await (const document of cursor) {
    scanned++;
    if (!eligibleSerial(document._deviceId?._SerialNumber, duplicateSerials, seenSns)) { skippedSerial++; continue; }
    const detail = safeCpeDetails(document);
    seenSns.add(detail.serial);
    const lastInformMs = detail.lastInform ? new Date(detail.lastInform).getTime() : NaN;
    const online = Number.isFinite(lastInformMs) ? Date.now() - lastInformMs <= CPE_ONLINE_MINUTES * 60000 : null;
    await captureCpeSnapshot({
      sn: detail.serial, genieacsId: detail.genieacsId, manufacturer: detail.manufacturer, model: detail.model,
      firmware: detail.firmware, hardware: detail.hardware, mac: detail.mac,
      login: detail.login, wanIp: detail.wanIp, lastInform: detail.lastInform, online, uptime: detail.uptimeMetric,
      fields: detail.fields, wifiClients: detail.wifiClients, neighbors: detail.neighbors,
      wifiChannels: detail.wifiChannels, wifiSiteSurvey: detail.wifiSiteSurvey
    });
    snapshots++;
    await recordTraffic(detail.serial, trafficSamples(document, Date.now(), staleAfterMs), detail.uptimeMetric);
    if (!detail.cpu?.timestamp) continue;
    const parameterTime = new Date(detail.cpu.timestamp);
    if (Number.isNaN(parameterTime.getTime()) || Date.now() - parameterTime.getTime() > staleAfterMs) continue;
    await recordCpuSample(detail.serial, detail.cpu);
    sampled++;
  }
  const missingFromInventory = await markCpesMissingFromInventory(seenSns, duplicateSerials);
  const lifecycle = await checkCpeAbandonmentAndArchiving();
  await purgeOldHistoryData();
  app.log.info({ scanned, snapshots, sampled, missingSerial, duplicateSerials: duplicateCount, skippedSerial, missingFromInventory, abandoned: lifecycle.abandoned, archived: lifecycle.archived, intervalMinutes: Math.round(cpuSampleIntervalMs() / 60000), onlineMinutes: CPE_ONLINE_MINUTES }, "Snapshot somente leitura das CPEs concluído");
}

async function findUniqueCpeBySn(sn) {
  const count = await database.collection("devices").countDocuments({ "_deviceId._SerialNumber": sn }, { limit: 2 });
  if (count > 1) return { duplicate: true };
  const document = await database.collection("devices").findOne({ "_deviceId._SerialNumber": sn }, { projection: CPE_DETAIL_PROJECTION });
  return { document: document || null };
}

app.get("/analytics/api/cpes/:id", async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    if (!sn) return reply.code(400).send({ error: "SN obrigatório." });
    const result = await findUniqueCpeBySn(sn);
    if (result.duplicate) return reply.code(409).send({ error: "SN duplicado no GenieACS; esta CPE foi ignorada para evitar associar dados ao equipamento errado." });
    if (!result.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    const cpe = safeCpeDetails(result.document);
    const samples = historyAvailable() ? await getCpuSamples(sn, 720) : [];
    const stored = historyAvailable() ? await getCpeCurrentState(sn) : null;
    return {
      cpe: { ...cpe, ...stored, wifiScore: calculateWifiScore(cpe), id: sn, serial: sn },
      cpuHistory: (samples || []).map(sample => ({
        timestamp: new Date(sample.collectedAt).toISOString(), value: Number(sample.value), path: sample.parameterPath,
        parameterTimestamp: sample.parameterTimestamp ? new Date(sample.parameterTimestamp).toISOString() : null
      })),
      historyAvailable: historyAvailable(), sampleIntervalMinutes: Math.round(cpuSampleIntervalMs() / 60000), retentionDays: cpuSampleRetentionDays()
    };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar os dados desta CPE." });
  }
});

app.get("/analytics/api/cpes/:id/diff", async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const result = await findUniqueCpeBySn(sn);
    if (result.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!result.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    const current = safeCpeDetails(result.document);
    return { sn, ...await compareCpeSnapshot(sn, current.fields), retentionDays: cpeDiffRetentionDays(), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível comparar o estado atual com o snapshot." });
  }
});

app.get("/analytics/api/cpes/:id/configuration", async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const result = await findUniqueCpeBySn(sn);
    if (result.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!result.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    const current = safeCpeDetails(result.document);
    const [changes, snapshots, comparison] = await Promise.all([
      getCpeChanges(sn), getCpeSnapshots(sn, 1), compareCpeSnapshot(sn, current.fields)
    ]);
    return {
      sn, fields: sanitizeSnapshotFields(current.fields), changes,
      currentDiff: comparison.changes,
      latestSnapshotAt: snapshots[0]?.capturedAt || null,
      retentionDays: cpeDiffRetentionDays(), generatedAt: new Date().toISOString()
    };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar o estado e o histórico seguro da configuração." });
  }
});

app.get("/analytics/api/cpes/:id/diagnostic", async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const result = await findUniqueCpeBySn(sn);
    if (result.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!result.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    const cpe = safeCpeDetails(result.document);
    const lastInformMs = cpe.lastInform ? new Date(cpe.lastInform).getTime() : NaN;
    const staleAfterMinutes = CPE_ONLINE_MINUTES;
    const ageMinutes = Number.isFinite(lastInformMs) ? Math.max(0, Math.floor((Date.now() - lastInformMs) / 60000)) : null;
    return {
      sn, status: ageMinutes == null ? "unknown" : ageMinutes <= staleAfterMinutes ? "recent" : "stale",
      lastInform: cpe.lastInform, ageMinutes, staleAfterMinutes, cpu: cpe.cpu,
      uptime: cpe.uptime, login: cpe.login?.value || null, wanIp: cpe.wanIp,
      dnsServers: cpe.dns.map(item => item.value), wifiClientCount: cpe.wifiClients.length,
      neighborCount: cpe.neighbors.length, generatedAt: new Date().toISOString()
    };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível montar o diagnóstico atual da CPE." });
  }
});

async function requireUniqueSerial(request, reply) {
  const sn = request.params.id.trim().slice(0, 160);
  if (!sn) return reply.code(400).send({ error: "SN ausente." });
  try {
    const count = await database.collection("devices").countDocuments({ "_deviceId._SerialNumber": sn }, { limit: 2, maxTimeMS: 5000 });
    if (count > 1) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!count) return reply.code(404).send({ error: "SN não encontrado no inventário." });
  } catch {
    return reply.code(503).send({ error: "Não foi possível validar o SN." });
  }
}

app.get("/analytics/api/cpes/:id/history", { preHandler: requireUniqueSerial }, async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    return { sn, events: await getCpeLifecycle(sn) };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar o histórico da CPE." });
  }
});

app.get("/analytics/api/cpes/:id/timeline", async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const result = await findUniqueCpeBySn(sn);
    if (result.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!result.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco PostgreSQL de histórico não configurado." });
    return { sn, ...await getCpeTimeline(sn, 7), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível montar a linha do tempo da CPE." });
  }
});

app.get("/analytics/api/cpes/:id/reboots", async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const result = await findUniqueCpeBySn(sn);
    if (result.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!result.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco PostgreSQL de histórico não configurado." });
    const cpe = safeCpeDetails(result.document);
    return { sn, uptimeReported: Boolean(cpe.uptimeMetric), ...await getCpeReboots(sn, 7), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar o histórico de reinicializações." });
  }
});

app.get("/analytics/api/cpes/:id/traffic", async (request, reply) => {
  const sn = String(request.params.id || "").trim();
  const hours = Number(request.query.hours ?? 24);
  if (!sn || sn.length > 160 || !Number.isInteger(hours) || hours < 1 || hours > 720)
    return reply.code(400).send({ error: "Informe um SN válido e um intervalo de 1 a 720 horas." });
  try {
    const count = await database.collection("devices").countDocuments({ "_deviceId._SerialNumber": sn }, { limit: 2 });
    if (!count) return reply.code(404).send({ error: "CPE não encontrada." });
    if (count > 1) return reply.code(409).send({ error: "SN duplicado no GenieACS." });
    return { sn, hours, ...await getTraffic(sn, hours) };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar o tráfego." });
  }
});

app.get("/analytics/api/cpes/:id/logins", { preHandler: requireUniqueSerial }, async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try { return { sn, items: await getCpeLoginHistory(sn) }; }
  catch (error) { request.log.error(error); return reply.code(503).send({ error: "Não foi possível carregar o histórico de logins." }); }
});

app.get("/analytics/api/cpes/:id/clients", { preHandler: requireUniqueSerial }, async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const [hosts, wifi] = await Promise.all([getCpeNeighbors(sn), getCpeWifiClients(sn)]);
    const byMac = new Map();
    for (const host of hosts) {
      const key = String(host.mac || "").toLowerCase();
      if (!key) continue;
      byMac.set(key, { ...host, connectionType: /wifi|wireless|802\.11/i.test(String(host.interfaceType || "")) ? "Wi-Fi" : host.interfaceType || "LAN", wifi: false, rssi: null });
    }
    for (const client of wifi) {
      const key = String(client.mac || "").toLowerCase();
      if (!key) continue;
      byMac.set(key, { ...(byMac.get(key) || {}), ...client, connectionType: "Wi-Fi", wifi: true });
    }
    return { sn, observationWindowMinutes: Math.ceil((cpuSampleIntervalMs() * 2) / 60000), items: [...byMac.values()].sort((a, b) => String(a.hostname || a.mac).localeCompare(String(b.hostname || b.mac), "pt-BR")) };
  } catch (error) { request.log.error(error); return reply.code(503).send({ error: "Erro ao carregar clientes observados pela CPE." }); }
});

app.get("/analytics/api/cpes/:id/neighbors", { preHandler: requireUniqueSerial }, async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try { return { sn, items: await getCpeNeighbors(sn) }; }
  catch (error) { request.log.error(error); return reply.code(503).send({ error: "Não foi possível carregar vizinhos da CPE." }); }
});

app.get("/analytics/api/cpes/:id/wifi", { preHandler: requireUniqueSerial }, async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try { return { sn, items: await getCpeWifiClients(sn) }; }
  catch (error) { request.log.error(error); return reply.code(503).send({ error: "Erro ao carregar clientes Wi-Fi." }); }
});

app.get("/analytics/api/cpes/:id/wifi-analysis", { preHandler: requireUniqueSerial }, async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const [channels, survey] = await Promise.all([getCpeWifiChannelHistory(sn), getCpeWifiSiteSurvey(sn)]);
    return { sn, channels, survey };
  } catch (error) { request.log.error(error); return reply.code(503).send({ error: "Erro ao carregar análise de rádio." }); }
});


app.get("/analytics/api/cpes/map/points", { preHandler: mapReadAccess }, async (request, reply) => {
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco de histórico não configurado." });
    const locations = await getCpeLocations();
    const locationBySn = new Map((locations || []).map(location => [location.sn, location]));
    const devices = await database.collection("devices").aggregate([
      { $match: { "_deviceId._SerialNumber": { $type: "string", $ne: "" } } },
      { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
      { $match: { count: 1 } }, { $replaceRoot: { newRoot: "$device" } },
      { $sort: { _id: 1 } }, { $limit: 10000 },
      { $project: { _id: 1, "_deviceId._SerialNumber": 1, "_deviceId._Manufacturer": 1, "_deviceId._ProductClass": 1 } }
    ], { maxTimeMS: 30000 }).toArray();
    const cpes = devices.map(device => {
      const sn = String(device._deviceId?._SerialNumber), location = locationBySn.get(sn);
      return {
        id: sn, label: sn,
        manufacturer: device._deviceId?._Manufacturer || null, model: device._deviceId?._ProductClass || null,
        latitude: location ? Number(location.latitude) : null, longitude: location ? Number(location.longitude) : null,
        cep: location?.cep || "", street: location?.street || "", complement: location?.complement || "",
        neighborhood: location?.neighborhood || "", city: location?.city || "", state: location?.state || ""
      };
    });
    return { points: cpes.filter(cpe => cpe.latitude !== null && cpe.longitude !== null), cpes, generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar os pontos do mapa." });
  }
});

app.post("/analytics/api/cpes/:id/location", { preHandler: mapWriteAccess }, async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  const body = request.body || {};
  const cep = String(body.cep || "").replace(/\D/g, "");
  const state = String(body.state || "").trim().toUpperCase();
  const latitude = Number(body.latitude), longitude = Number(body.longitude);
  if (!sn || !/^\d{8}$/.test(cep) || !/^[A-Z]{2}$/.test(state) || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return reply.code(400).send({ error: "Informe CPE, CEP válido, UF e coordenadas dentro dos limites." });
  }
  if (!historyAvailable()) return reply.code(503).send({ error: "Banco de histórico não configurado." });
  try {
    const match = await findUniqueCpeBySn(sn);
    if (match.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!match.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    await saveCpeLocation(sn, {
      cep,
      street: String(body.street || "").slice(0, 160),
      complement: String(body.complement || "").slice(0, 120),
      neighborhood: String(body.neighborhood || "").slice(0, 120),
      city: String(body.city || "").slice(0, 120),
      state, latitude, longitude
    }, request.analyticsSession.username);
    return { saved: true, sn };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível salvar a localização da CPE." });
  }
});

const CPE_LIST_COLUMNS = ["name", "manufacturer", "model", "firmware", "hardware", "mac", "login", "wanIp", "lastInform"];
const DEFAULT_CPE_LIST_COLUMNS = ["name", "manufacturer", "model", "login", "wanIp", "firmware", "lastInform"];

app.get("/analytics/api/profile/cpe-list", async (request, reply) => {
  try {
    const preferences = await getCpeListProfile(request.analyticsSession.username);
    const columns = preferences?.columns
      ? preferences.version === 2 ? preferences.columns : [...new Set([...preferences.columns, "login", "wanIp"])]
      : DEFAULT_CPE_LIST_COLUMNS;
    return { columns };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar as colunas do perfil." });
  }
});

app.put("/analytics/api/profile/cpe-list", async (request, reply) => {
  const columns = request.body?.columns;
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > CPE_LIST_COLUMNS.length ||
      columns.some(column => !CPE_LIST_COLUMNS.includes(column)) || new Set(columns).size !== columns.length ||
      !columns.includes("name")) {
    return reply.code(400).send({ error: "Selecione colunas válidas, sem repetição, mantendo o nome da CPE visível." });
  }
  try {
    await saveCpeListProfile(request.analyticsSession.username, { version: 2, columns });
    return { saved: true, columns };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível salvar as colunas no perfil." });
  }
});

app.get("/analytics/api/inventory/device-facets", async (request, reply) => {
  try {
    const facets = await database.collection("devices").aggregate([
      { $match: { "_deviceId._SerialNumber": { $type: "string", $ne: "" } } },
      { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
      { $match: { count: 1 } },
      { $replaceRoot: { newRoot: "$device" } },
      { $project: {
        manufacturer: { $ifNull: ["$_deviceId._Manufacturer", { $ifNull: ["$InternetGatewayDevice.DeviceInfo.Manufacturer._value", "$Device.DeviceInfo.Manufacturer._value"] }] },
        model: { $ifNull: ["$_deviceId._ProductClass", { $ifNull: ["$InternetGatewayDevice.DeviceInfo.ProductClass._value", "$Device.DeviceInfo.ProductClass._value"] }] }
      } },
      { $group: { _id: { manufacturer: { $ifNull: ["$manufacturer", "Fabricante não informado"] }, model: { $ifNull: ["$model", "Modelo não informado"] } }, count: { $sum: 1 } } },
      { $sort: { "_id.manufacturer": 1, count: -1, "_id.model": 1 } },
      { $group: { _id: "$_id.manufacturer", count: { $sum: "$count" }, models: { $push: { name: "$_id.model", count: "$count" } } } },
      { $sort: { _id: 1 } }
    ], { maxTimeMS: 30000 }).toArray();
    return { manufacturers: facets.map(item => ({ name: item._id, count: item.count, models: item.models })) };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível montar a navegação por fabricante e modelo." });
  }
});

app.get("/analytics/api/inventory/devices/serial-summary", async (request, reply) => {
  try {
    return await serialSummary(database, request.log);
  } catch {
    return reply.code(503).send({ error: "Diagnóstico de SN indisponível." });
  }
});

app.get("/analytics/api/inventory/:kind", async (request, reply) => {
  const kind = String(request.params.kind || "");
  const config = inventoryListConfig[kind];
  if (!config) return reply.code(404).send({ error: "Lista de inventário não encontrada." });

  const page = Math.max(1, Number.parseInt(String(request.query.page || "1"), 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(String(request.query.limit || "25"), 10) || 25));
  if (page > 10000) return reply.code(400).send({ error: "Página fora do limite." });
  const search = String(request.query.search || "").trim().slice(0, 80);
  const filters = [];
  if (search) filters.push({ $or: config.searchFields.map(field => ({ [field]: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } })) });
  const manufacturer = String(request.query.manufacturer || "").trim().slice(0, 120);
  const model = String(request.query.model || "").trim().slice(0, 120);
  const manufacturerFields = ["_deviceId._Manufacturer", "InternetGatewayDevice.DeviceInfo.Manufacturer._value", "Device.DeviceInfo.Manufacturer._value"];
  const modelFields = ["_deviceId._ProductClass", "InternetGatewayDevice.DeviceInfo.ProductClass._value", "Device.DeviceInfo.ProductClass._value"];
  for (const [selected, fields, missingLabel] of [[manufacturer, manufacturerFields, "Fabricante não informado"], [model, modelFields, "Modelo não informado"]]) {
    if (!selected) continue;
    if (selected === missingLabel) filters.push({ $and: fields.map(field => ({ [field]: { $in: [null, ""] } })) });
    else filters.push({ $or: fields.map(field => ({ [field]: selected })) });
  }
  const filter = filters.length > 1 ? { $and: filters } : filters[0] || {};

  try {
    const collection = database.collection(config.collection);
    if (kind === "devices") {
      const serialMatch = { "_deviceId._SerialNumber": { $type: "string", $regex: /\S/ } };
      const match = Object.keys(filter).length ? { $and: [filter, serialMatch] } : serialMatch;
      const grouping = [
        { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
        { $match: { count: 1 } }
      ];
      const [documents, countRows] = await Promise.all([
        collection.aggregate([
          { $match: match }, { $project: config.projection }, ...grouping,
          { $sort: { "device._lastInform": -1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit },
          { $replaceRoot: { newRoot: "$device" } }
        ], { maxTimeMS: 30000 }).toArray(),
        collection.aggregate([{ $match: match }, { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 } } }, { $match: { count: 1 } }, { $count: "total" }], { maxTimeMS: 30000 }).toArray()
      ]);
      const total = countRows[0]?.total || 0;
      return { kind, page, limit, total, pages: Math.ceil(total / limit), search, generatedAt: new Date().toISOString(), items: documents.map(document => inventoryListRow(kind, document)) };
    }
    const [documents, total] = await Promise.all([
      collection.find(filter, { projection: config.projection }).sort(config.sort).skip((page - 1) * limit).limit(limit).toArray(),
      collection.countDocuments(filter, { maxTimeMS: 15000 })
    ]);
    return {
      kind,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      search,
      generatedAt: new Date().toISOString(),
      items: documents.map(document => inventoryListRow(kind, document))
    };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar esta lista do inventário." });
  }
});


app.get("/analytics/api/distribution", async (request, reply) => {
  try {
    const pipeline = [
      { $match: { "_deviceId._SerialNumber": { $type: "string", $ne: "" } } },
      { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
      { $match: { count: 1 } },
      { $replaceRoot: { newRoot: "$device" } },
      {
        $project: {
          manufacturer: {
            $ifNull: [
              "$_deviceId._Manufacturer",
              "$InternetGatewayDevice.DeviceInfo.Manufacturer._value"
            ]
          },
          model: {
            $ifNull: [
              "$_deviceId._ProductClass",
              "$InternetGatewayDevice.DeviceInfo.ProductClass._value"
            ]
          },
          firmware: {
            $ifNull: [
              "$InternetGatewayDevice.DeviceInfo.SoftwareVersion._value",
              "$Device.DeviceInfo.SoftwareVersion._value"
            ]
          }
        }
      },
      {
        $facet: {
          manufacturers: [
            {
              $group: {
                _id: { $ifNull: ["$manufacturer", "Não informado"] },
                devices: { $sum: 1 }
              }
            },
            { $sort: { devices: -1, _id: 1 } },
            { $limit: 20 }
          ],
          models: [
            {
              $group: {
                _id: {
                  manufacturer: { $ifNull: ["$manufacturer", "Não informado"] },
                  model: { $ifNull: ["$model", "Não informado"] }
                },
                devices: { $sum: 1 }
              }
            },
            { $sort: { devices: -1 } },
            { $limit: 30 }
          ],
          firmware: [
            {
              $group: {
                _id: { $ifNull: ["$firmware", "Não informado"] },
                devices: { $sum: 1 }
              }
            },
            { $sort: { devices: -1 } },
            { $limit: 20 }
          ]
        }
      }
    ];

    const [result] = await database
      .collection("devices")
      .aggregate(pipeline, { maxTimeMS: 30000 })
      .toArray();

    return {
      generatedAt: new Date().toISOString(),
      manufacturers: result.manufacturers,
      models: result.models,
      firmware: result.firmware
    };
  } catch (error) {
    request.log.error(error);
    reply.code(503);
    return { error: "Não foi possível calcular as distribuições" };
  }
});

app.get("/analytics/api/manufacturers/:manufacturer/models", async (request, reply) => {
  const manufacturer = String(request.params.manufacturer || "").trim();
  if (!manufacturer || manufacturer.length > 120) {
    return reply.code(400).send({ error: "Fabricante inválido." });
  }

  try {
    const [result] = await database.collection("devices").aggregate([
      {
        $project: {
          manufacturer: { $ifNull: ["$_deviceId._Manufacturer", "$InternetGatewayDevice.DeviceInfo.Manufacturer._value"] },
          model: { $ifNull: ["$_deviceId._ProductClass", "$InternetGatewayDevice.DeviceInfo.ProductClass._value"] },
          firmware: { $ifNull: ["$InternetGatewayDevice.DeviceInfo.SoftwareVersion._value", "$Device.DeviceInfo.SoftwareVersion._value"] }
        }
      },
      { $match: { manufacturer } },
      {
        $facet: {
          total: [{ $count: "devices" }],
          models: [
            { $group: { _id: { $ifNull: ["$model", "Não informado"] }, devices: { $sum: 1 } } },
            { $sort: { devices: -1, _id: 1 } },
            { $limit: 200 }
          ],
          firmware: [
            { $group: { _id: { model: { $ifNull: ["$model", "Não informado"] }, version: { $ifNull: ["$firmware", "Não informado"] } }, devices: { $sum: 1 } } },
            { $sort: { devices: -1, "_id.model": 1 } },
            { $limit: 500 }
          ]
        }
      }
    ], { maxTimeMS: 30000 }).toArray();

    const firmwareByModel = new Map();
    for (const item of result?.firmware || []) {
      const model = item._id.model;
      if (!firmwareByModel.has(model)) firmwareByModel.set(model, []);
      firmwareByModel.get(model).push({ version: item._id.version, devices: item.devices });
    }
    return {
      manufacturer,
      totalDevices: result?.total?.[0]?.devices || 0,
      models: (result?.models || []).map(item => ({
        model: item._id,
        devices: item.devices,
        firmware: firmwareByModel.get(item._id) || []
      })),
      generatedAt: new Date().toISOString()
    };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar os modelos deste fabricante." });
  }
});


app.get("/analytics/api/data-quality", async (request, reply) => {
  try {
    const [result] = await database.collection("devices").aggregate([
      { $match: { "_deviceId._SerialNumber": { $type: "string", $ne: "" } } },
      { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
      { $match: { count: 1 } },
      { $replaceRoot: { newRoot: "$device" } },
      {
        $project: {
          manufacturer: {
            $ifNull: [
              "$_deviceId._Manufacturer",
              "$InternetGatewayDevice.DeviceInfo.Manufacturer._value"
            ]
          },
          model: {
            $ifNull: [
              "$_deviceId._ProductClass",
              "$InternetGatewayDevice.DeviceInfo.ProductClass._value"
            ]
          },
          firmware: {
            $ifNull: [
              "$InternetGatewayDevice.DeviceInfo.SoftwareVersion._value",
              "$Device.DeviceInfo.SoftwareVersion._value"
            ]
          },
          lastInform: "$_lastInform"
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          manufacturerIdentified: {
            $sum: { $cond: [{ $ne: ["$manufacturer", null] }, 1, 0] }
          },
          modelIdentified: {
            $sum: { $cond: [{ $ne: ["$model", null] }, 1, 0] }
          },
          firmwareIdentified: {
            $sum: { $cond: [{ $ne: ["$firmware", null] }, 1, 0] }
          },
          lastInformPresent: {
            $sum: { $cond: [{ $ne: ["$lastInform", null] }, 1, 0] }
          }
        }
      },
      {
        $project: {
          _id: 0,
          total: 1,
          manufacturerIdentified: 1,
          modelIdentified: 1,
          firmwareIdentified: 1,
          lastInformPresent: 1,
          manufacturerMissing: { $subtract: ["$total", "$manufacturerIdentified"] },
          modelMissing: { $subtract: ["$total", "$modelIdentified"] },
          firmwareMissing: { $subtract: ["$total", "$firmwareIdentified"] },
          lastInformMissing: { $subtract: ["$total", "$lastInformPresent"] }
        }
      }
    ], { maxTimeMS: 30000 }).toArray();

    return {
      generatedAt: new Date().toISOString(),
      quality: result || {}
    };
  } catch (error) {
    request.log.error(error);
    reply.code(503);
    return { error: "Não foi possível avaliar a qualidade do inventário" };
  }
});

app.addHook("onClose", async () => {
  if (activeOperationalClient !== client) await activeOperationalClient.close().catch(() => {});
  await client.close();
});

try {
  if (SERVE_FRONTEND) {
    await app.register(fastifyStatic, {
      root: FRONTEND_DIST,
      prefix: "/analytics/",
      wildcard: false
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith("/analytics/api/")) {
        return reply.code(404).send({ error: "Rota não encontrada" });
      }
      return reply.sendFile("index.html");
    });
  }

  await client.connect();
  database = client.db(OPERATIONAL_DATABASE);
  await initHistoryStore();
  const legacyControlUri = await controlMigrationComplete() ? "" : process.env.ANALYTICS_LEGACY_CONTROL_URI || process.env.ANALYTICS_AUTH_URI || "";
  let legacyControlClient = null, legacyDatabase = null;
  if (legacyControlUri) {
    legacyControlClient = new MongoClient(legacyControlUri, { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics-one-time-migration" });
    await legacyControlClient.connect();
    const legacyDatabaseName = process.env.ANALYTICS_AUTH_DB || decodeURIComponent(new URL(legacyControlUri).pathname.replace(/^\//, ""));
    if (!legacyDatabaseName) throw new Error("ANALYTICS_AUTH_DB ou nome do banco na URI legado é obrigatório durante a migração");
    legacyDatabase = legacyControlClient.db(legacyDatabaseName);
  }
  const initialPassword = String(process.env.ANALYTICS_INITIAL_ADMIN_PASSWORD || "");
  const bootstrapUser = initialPassword.length >= 12 ? { username: "admin", ...passwordFields(initialPassword) } : null;
  const environmentConnections = [
    { envKey: "MONGODB_URI", name: "GenieACS principal", database: process.env.MONGODB_DATABASE || "genieacs", uri: process.env.MONGODB_URI, preferred: true },
    { envKey: "MONGODB_URI_2", name: "GenieACS secundário", database: process.env.MONGODB_DATABASE_2 || "genieacs", uri: process.env.MONGODB_URI_2, preferred: false }
  ].filter(item => item.uri).map(item => ({ ...item, id: randomUUID(), uriEncrypted: encryptValue(item.uri) }));
  await initializeControlStore({ legacyDatabase, operationalDatabase: database, bootstrapUser, mode: APP_MODE, environmentConnections, encryptConnectionUri: encryptValue });
  if (APP_MODE === "development" && process.env.ANALYTICS_DEV_ADMIN_PASSWORD) {
    const devAdminPassword = String(process.env.ANALYTICS_DEV_ADMIN_PASSWORD).slice(0, 256);
    const updated = await updateAppUserPassword("admin", passwordFields(devAdminPassword));
    if (!updated) throw new Error("ANALYTICS_DEV_ADMIN_PASSWORD definido, mas o usuário admin não existe no banco local");
    app.log.info("Senha de desenvolvimento aplicada ao admin somente em modo development");
  }
  if (legacyControlClient) await legacyControlClient.close();
  if (legacyControlUri) app.log.info("Migração de dados administrativos MongoDB → PostgreSQL concluída/verificada");
  const collectOnce = process.argv.includes("--collect-once");
  if (collectOnce) {
    if (!historyAvailable()) throw new Error("Coleta requer histórico configurado");
  } else if (historyAvailable()) {
    const firstCpuSample = setTimeout(() => collectCpeCpuSnapshots().catch(error => app.log.error({ err: error }, "Falha na coleta CPU CPE")), 10000);
    const cpuSampleTimer = setInterval(() => collectCpeCpuSnapshots().catch(error => app.log.error({ err: error }, "Falha na coleta CPU CPE")), cpuSampleIntervalMs());
    firstCpuSample.unref(); cpuSampleTimer.unref();
    app.addHook("onClose", async () => { clearTimeout(firstCpuSample); clearInterval(cpuSampleTimer); await closeHistoryStore(); });
    app.log.info({ intervalMinutes: Math.round(cpuSampleIntervalMs() / 60000), retentionDays: cpuSampleRetentionDays() }, "Histórico de CPU das CPEs habilitado");
  } else {
    app.log.warn("Histórico de CPU desabilitado: configure ANALYTICS_HISTORY_URL");
  }
  const selected = await activeMongoConnection();
  if (selected) {
    try {
      const selectedClient = new MongoClient(decryptValue(selected.uri_encrypted), { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics" });
      await selectedClient.connect();
      await selectedClient.db(selected.database_name).command({ ping: 1 });
      activeOperationalClient = selectedClient;
      database = selectedClient.db(selected.database_name);
    } catch (error) {
      if (collectOnce) throw error;
      app.log.error({ err: error }, "Conexão operacional marcada como ativa indisponível; mantendo MONGODB_URI");
    }
  }

  if (collectOnce) {
    try {
      await collectCpeCpuSnapshots();
    } finally {
      await app.close();
      await closeHistoryStore();
    }
  } else {
    await app.listen({ port: PORT, host: HOST });

    const protocol = process.env.TLS_ENABLED === "false" ? "http" : "https";
    app.log.info(`Analytics API disponível em ${protocol}://${HOST}:${PORT}`);
  }
} catch (error) {
  app.log.error(error);
  await closeHistoryStore().catch(() => {});
  await client.close().catch(() => {});
  process.exit(1);
}
