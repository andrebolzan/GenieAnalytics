import Fastify from "fastify";
import { readFileSync, statfsSync } from "node:fs";
import os from "node:os";
import { randomBytes, scryptSync, createCipheriv, createDecipheriv, createHash } from "node:crypto";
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
import { closeHistoryStore, cpuSampleIntervalMs, cpuSampleRetentionDays, getCpeListProfile, getCpeLocations, getCpuSamples, historyAvailable, initHistoryStore, pingHistoryStore, purgeOldCpuSamples, recordCpuSample, saveCpeListProfile, saveCpeLocation } from "./history.mjs";

const PORT = Number(process.env.PORT || 3080);
const HOST = "0.0.0.0";
const FRONTEND_DIST = process.env.FRONTEND_DIST || "/opt/genieacs/analytics/frontend/dist";
const APP_MODE = process.env.APP_MODE || "production";
const OPERATIONAL_DATABASE = process.env.MONGODB_DATABASE || "genieacs";
const AUTH_DATABASE_NAME = process.env.ANALYTICS_AUTH_DB;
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
  if (!AUTH_DATABASE_NAME) throw new Error("ANALYTICS_AUTH_DB não definida");
  if (!process.env.ANALYTICS_HISTORY_URL) throw new Error("ANALYTICS_HISTORY_URL deve apontar para o PostgreSQL do Analytics");
  if (APP_MODE === "development") {
    if (!OPERATIONAL_DATABASE.endsWith("_dev") || !AUTH_DATABASE_NAME.endsWith("_dev")) throw new Error("development exige bancos operacionais e administrativos com sufixo _dev");
    if (process.env.MONGODB_DATABASE_2 && !process.env.MONGODB_DATABASE_2.endsWith("_dev")) throw new Error("development exige sufixo _dev no segundo banco operacional");
    const localHosts = new Set(["mongo", "history-db", "localhost", "127.0.0.1", "::1"]);
    for (const [label, uri] of [["MONGODB_URI", URI], ["MONGODB_URI_2", process.env.MONGODB_URI_2], ["ANALYTICS_AUTH_URI", process.env.ANALYTICS_AUTH_URI]]) {
      if (uri && !localHosts.has(mongoHost(uri))) throw new Error(`${label} em development deve apontar somente para MongoDB local`);
    }
    if (!localHosts.has(historyHost(process.env.ANALYTICS_HISTORY_URL))) throw new Error("ANALYTICS_HISTORY_URL em development deve apontar somente para PostgreSQL local");
  } else if (OPERATIONAL_DATABASE.endsWith("_dev") || AUTH_DATABASE_NAME.endsWith("_dev") || (process.env.MONGODB_DATABASE_2 || "").endsWith("_dev") || new URL(process.env.ANALYTICS_HISTORY_URL).pathname.replace(/^\//, "").endsWith("_dev")) {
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
let authDatabase;
const startedAt = Date.now();

function passwordFields(password) {
  const salt = randomBytes(16).toString("hex");
  return { salt, passwordHash: scryptSync(password, salt, 64).toString("hex") };
}

async function ensureBootstrapAdmin(db) {
  const marker = await db.collection("settings").findOne({ _id: "bootstrap-admin-v05" });
  if (marker) return;
  const initialPassword = String(process.env.ANALYTICS_INITIAL_ADMIN_PASSWORD || "");
  if (initialPassword.length < 12) throw new Error("Defina ANALYTICS_INITIAL_ADMIN_PASSWORD (mínimo 12 caracteres) antes do bootstrap do administrador");
  const fields = passwordFields(initialPassword);
  await db.collection("users").updateOne(
    { username: "admin" },
    { $set: { ...fields, username: "admin", role: "admin", active: true, mustChangePassword: true, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );
  await db.collection("settings").insertOne({ _id: "bootstrap-admin-v05", appliedAt: new Date() });
}

async function assertRuntimeMode(db) {
  const marker = await db.collection("settings").findOne({ _id: "runtime-mode" });
  if (marker && marker.mode !== APP_MODE) throw new Error(`Modo do processo (${APP_MODE}) diverge do banco (${marker.mode}); inicialização bloqueada`);
  if (!marker) await db.collection("settings").insertOne({ _id: "runtime-mode", mode: APP_MODE, initializedAt: new Date() });
}

async function ensureEnvironmentConnections(db) {
  const sources = [
    { key: "MONGODB_URI", name: "GenieACS principal", database: process.env.MONGODB_DATABASE || "genieacs", active: true },
    { key: "MONGODB_URI_2", name: "GenieACS secundário", database: process.env.MONGODB_DATABASE_2 || "genieacs", active: false }
  ];
  for (const source of sources) {
    const uri = process.env[source.key];
    if (!uri || await db.collection("connections").findOne({ envKey: source.key })) continue;
    try {
      const hasActive = await db.collection("connections").countDocuments({ active: true });
      await db.collection("connections").insertOne({
        name: source.name, database: source.database, uri: encryptValue(uri), source: "environment",
        envKey: source.key, active: source.active && hasActive === 0, createdAt: new Date()
      });
    } catch (error) { app.log.warn({ err: error }, "Não foi possível registrar conexão de ambiente na administração"); }
  }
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

function publicConnection(item) {
  return { id: item._id, name: item.name, database: item.database, active: Boolean(item.active), source: item.source || "saved", updatedAt: item.updatedAt };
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

installAuth(app, () => authDatabase);

app.get("/analytics/api/admin/users", { preHandler: adminOnly }, async () => {
  return await authDatabase.collection("users").find({}, { projection: { passwordHash: 0, salt: 0 } }).sort({ username: 1 }).toArray();
});

app.post("/analytics/api/admin/users", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.body?.username || "").trim().toLowerCase();
  const password = String(request.body?.password || "");
  const role = request.body?.role === "admin" ? "admin" : "viewer";
  if (!/^[a-z0-9_-]{3,40}$/.test(username) || password.length < 8 || password.length > 256) return reply.code(400).send({ error: "Informe usuário válido e senha provisória com pelo menos 8 caracteres." });
  if (await authDatabase.collection("users").findOne({ username })) return reply.code(409).send({ error: "Este usuário já existe." });
  await authDatabase.collection("users").insertOne({ username, ...passwordFields(password), role, active: true, mustChangePassword: true, createdAt: new Date(), createdBy: request.analyticsSession.username });
  return reply.code(201).send({ created: true, username });
});

app.patch("/analytics/api/admin/users/:username", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.params.username).toLowerCase();
  const current = await authDatabase.collection("users").findOne({ username });
  if (!current) return reply.code(404).send({ error: "Usuário não encontrado." });
  const active = request.body?.active === undefined ? current.active !== false : Boolean(request.body.active);
  const role = request.body?.role === "admin" || request.body?.role === "viewer" ? request.body.role : current.role;
  if (current.role === "admin" && current.active !== false && (!active || role !== "admin")) {
    const admins = await authDatabase.collection("users").countDocuments({ role: "admin", active: true });
    if (admins <= 1) return reply.code(400).send({ error: "Não é permitido desativar ou rebaixar o último administrador ativo." });
  }
  await authDatabase.collection("users").updateOne({ username }, { $set: { active, role, updatedAt: new Date(), updatedBy: request.analyticsSession.username } });
  if (!active || role !== "admin" && current.role === "admin") revokeSessions(username);
  return { updated: true };
});

app.post("/analytics/api/admin/users/:username/reset-password", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.params.username).toLowerCase();
  const password = String(request.body?.password || "");
  if (password.length < 8 || password.length > 256) return reply.code(400).send({ error: "A senha provisória deve ter pelo menos 8 caracteres." });
  const result = await authDatabase.collection("users").updateOne({ username }, { $set: { ...passwordFields(password), mustChangePassword: true, updatedAt: new Date() } });
  if (!result.matchedCount) return reply.code(404).send({ error: "Usuário não encontrado." });
  revokeSessions(username);
  return { reset: true, mustChangePassword: true };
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
  application: "GenieACS Analytics", version: "0.8.0-preview", startedAt: new Date(startedAt).toISOString(),
  nodeVersion: process.version, activeDatabase: database.databaseName, runtimeMode: APP_MODE,
  historyStore: "PostgreSQL",
  developmentDataTools: false, accessMode: "read-only queries"
}));

app.get("/analytics/api/admin/settings", { preHandler: adminOnly }, async () => {
  const item = await authDatabase.collection("settings").findOne({ _id: "application" });
  return item?.value || { siteName: "GenieACS Analytics", refreshSeconds: 60, timezone: "America/Sao_Paulo" };
});

app.put("/analytics/api/admin/settings", { preHandler: adminOnly }, async (request, reply) => {
  const refreshSeconds = Number(request.body?.refreshSeconds);
  const siteName = String(request.body?.siteName || "").trim().slice(0, 80);
  const timezone = String(request.body?.timezone || "America/Sao_Paulo").slice(0, 60);
  let validTimezone = true;
  try { new Intl.DateTimeFormat("pt-BR", { timeZone: timezone }).format(); } catch { validTimezone = false; }
  if (!siteName || !Number.isInteger(refreshSeconds) || refreshSeconds < 15 || refreshSeconds > 3600 || !validTimezone) return reply.code(400).send({ error: "Configuração inválida." });
  const value = { siteName, refreshSeconds, timezone };
  await authDatabase.collection("settings").updateOne({ _id: "application" }, { $set: { value, updatedAt: new Date(), updatedBy: request.analyticsSession.username } }, { upsert: true });
  return value;
});

app.get("/analytics/api/admin/connections", { preHandler: adminOnly }, async () => ({
  connections: await authDatabase.collection("connections").find({}, { projection: { uri: 0 } }).map(publicConnection).toArray(),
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
    const secret = encryptValue(uri);
    const doc = { name, database: dbName, uri: secret, active: false, updatedAt: new Date(), updatedBy: request.analyticsSession.username };
    const result = await authDatabase.collection("connections").insertOne(doc);
    return reply.code(201).send(publicConnection({ ...doc, _id: result.insertedId }));
  } catch (error) { return reply.code(500).send({ error: error.message || "Não foi possível salvar a conexão." }); }
});

app.put("/analytics/api/admin/connections/:id", { preHandler: adminOnly }, async (request, reply) => {
  const { ObjectId } = await import("mongodb");
  if (!ObjectId.isValid(request.params.id)) return reply.code(400).send({ error: "Identificador inválido." });
  const updates = { updatedAt: new Date(), updatedBy: request.analyticsSession.username };
  if (request.body?.name) updates.name = String(request.body.name).trim().slice(0, 80);
  if (request.body?.database) updates.database = String(request.body.database).trim().slice(0, 100);
  if (request.body?.uri) {
    const uri = String(request.body.uri);
    if (uri.length > 2048 || !/^mongodb(?:\+srv)?:\/\//i.test(uri)) return reply.code(400).send({ error: "URI MongoDB inválida." });
    try { validateConnectionUri(uri); } catch (error) { return reply.code(403).send({ error: error.message }); }
    try { updates.uri = encryptValue(uri); } catch (error) { return reply.code(500).send({ error: error.message }); }
  }
  const result = await authDatabase.collection("connections").updateOne({ _id: new ObjectId(request.params.id) }, { $set: updates });
  return result.matchedCount ? { updated: true } : reply.code(404).send({ error: "Conexão não encontrada." });
});

app.post("/analytics/api/admin/connections/:id/activate", { preHandler: adminOnly }, async (request, reply) => {
  const { ObjectId } = await import("mongodb");
  if (!ObjectId.isValid(request.params.id)) return reply.code(400).send({ error: "Identificador inválido." });
  const item = await authDatabase.collection("connections").findOne({ _id: new ObjectId(request.params.id) });
  if (!item) return reply.code(404).send({ error: "Conexão não encontrada." });
  let uri;
  try { uri = decryptValue(item.uri); } catch { return reply.code(500).send({ error: "Não foi possível descriptografar a conexão; revise ANALYTICS_CONFIG_KEY." }); }
  try { validateConnectionUri(uri); } catch (error) { return reply.code(403).send({ error: error.message }); }
  const nextClient = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics" });
  try { await nextClient.connect(); await nextClient.db(item.database).command({ ping: 1 }); }
  catch { await nextClient.close().catch(() => {}); return reply.code(503).send({ error: "A conexão não passou no teste e não foi ativada." }); }
  await authDatabase.collection("connections").updateMany({}, { $set: { active: false } });
  await authDatabase.collection("connections").updateOne({ _id: item._id }, { $set: { active: true, updatedAt: new Date() } });
  const previousClient = activeOperationalClient;
  activeOperationalClient = nextClient;
  database = nextClient.db(item.database);
  if (previousClient && previousClient !== client) await previousClient.close().catch(() => {});
  return { active: true, database: item.database };
});

app.delete("/analytics/api/admin/connections/:id", { preHandler: adminOnly }, async (request, reply) => {
  const { ObjectId } = await import("mongodb");
  if (!ObjectId.isValid(request.params.id)) return reply.code(400).send({ error: "Identificador inválido." });
  const item = await authDatabase.collection("connections").findOne({ _id: new ObjectId(request.params.id) });
  if (!item) return reply.code(404).send({ error: "Conexão não encontrada." });
  if (item.active) return reply.code(400).send({ error: "Ative outra conexão antes de excluir esta." });
  if (item.source === "environment") return reply.code(400).send({ error: "Conexões definidas no ambiente não podem ser excluídas por aqui." });
  await authDatabase.collection("connections").deleteOne({ _id: item._id });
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
  const item = await authDatabase.collection("settings").findOne({ _id: "application" });
  return item?.value || { siteName: "GenieACS Analytics", refreshSeconds: 60, timezone: "America/Sao_Paulo" };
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

const inventoryListConfig = {
  devices: {
    collection: "devices",
    projection: {
      _id: 1, _deviceId: 1, _lastInform: 1,
      "InternetGatewayDevice.DeviceInfo.Manufacturer._value": 1,
      "InternetGatewayDevice.DeviceInfo.ProductClass._value": 1,
      "InternetGatewayDevice.DeviceInfo.SoftwareVersion._value": 1,
      "Device.DeviceInfo.Manufacturer._value": 1,
      "Device.DeviceInfo.ProductClass._value": 1,
      "Device.DeviceInfo.SoftwareVersion._value": 1,
      "InternetGatewayDevice.DeviceInfo.HardwareVersion._value": 1,
      "Device.DeviceInfo.HardwareVersion._value": 1,
      "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.MACAddress._value": 1,
      "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.MACAddress._value": 1,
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
    const mac = value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.MACAddress._value") || value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.MACAddress._value") || value("Device.Ethernet.Interface.1.MACAddress._value");
    return { id, name: serial || id, title: serial || id, subtitle: `${manufacturer} · ${model}`, meta: `${firmware} · Último inform: ${date(document._lastInform) || "não informado"}`, manufacturer, model, serial: serial || "", firmware, hardware: hardware || "", mac: mac || "", lastInform: date(document._lastInform) };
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

function safeCpeDetails(document) {
  const values = leafValues(document);
  const find = (pattern) => values.find(item => pattern.test(item.path))?.value ?? null;
  const cpu = numericMetric(values, /(?:^|\.)(?:CPUUsage|CPUUsagePercentage|CPUUtilization|ProcessorLoad|ProcessorUsage)(?:\.|$)/i);
  return {
    id: String(document._id),
    manufacturer: document._deviceId?._Manufacturer || find(/(?:^|\.)(?:Manufacturer)(?:\.|$)/i),
    model: document._deviceId?._ProductClass || find(/(?:^|\.)(?:ProductClass|ModelName)(?:\.|$)/i),
    serial: document._deviceId?._SerialNumber || find(/(?:^|\.)(?:SerialNumber|Serial)(?:\.|$)/i),
    firmware: find(/(?:^|\.)(?:SoftwareVersion|FirmwareVersion)(?:\.|$)/i),
    hardware: find(/(?:^|\.)(?:HardwareVersion)(?:\.|$)/i),
    mac: find(/(?:^|\.)(?:MACAddress|WANMACAddress)(?:\.|$)/i),
    uptime: find(/(?:^|\.)(?:UpTime|Uptime)(?:\.|$)/i),
    lastInform: document._lastInform ? new Date(document._lastInform).toISOString() : null,
    cpu
  };
}

async function collectCpeCpuSnapshots() {
  if (!historyAvailable()) return;
  const staleAfterMs = cpuSampleIntervalMs() * 2;
  const projection = { _id: 1, _deviceId: 1, _lastInform: 1 };
  const cpuQuery = CPU_PARAMETER_PATHS.map(path => {
    projection[path] = 1;
    return { [`${path}._value`]: { $exists: true } };
  });
  const cursor = database.collection("devices").find({ $or: cpuQuery }, { projection }).maxTimeMS(120000);
  let scanned = 0, collected = 0;
  for await (const document of cursor) {
    scanned++;
    const detail = safeCpeDetails(document);
    if (!detail.cpu?.timestamp) continue;
    const parameterTime = new Date(detail.cpu.timestamp);
    if (Number.isNaN(parameterTime.getTime()) || Date.now() - parameterTime.getTime() > staleAfterMs) continue;
    await recordCpuSample(detail.id, detail.cpu);
    collected++;
  }
  await purgeOldCpuSamples();
  app.log.info({ scanned, collected, intervalMinutes: Math.round(cpuSampleIntervalMs() / 60000) }, "Amostragem somente leitura de CPU das CPEs concluída");
}

app.get("/analytics/api/cpes/:id", async (request, reply) => {
  const id = String(request.params.id || "").slice(0, 512);
  try {
    const document = await database.collection("devices").findOne({ _id: id });
    if (!document) return reply.code(404).send({ error: "CPE não encontrada." });
    const cpe = safeCpeDetails(document);
    const samples = historyAvailable() ? await getCpuSamples(id, 720) : [];
    return {
      cpe,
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

app.get("/analytics/api/cpes/map/points", { preHandler: adminOnly }, async (request, reply) => {
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco de histórico não configurado." });
    const locations = await getCpeLocations();
    const locationById = new Map((locations || []).map(location => [location.deviceId, location]));
    const devices = await database.collection("devices").find({}, { projection: { _id: 1, _deviceId: 1 } }).sort({ _id: 1 }).limit(10000).toArray();
    const cpes = devices.map(device => {
      const id = String(device._id), location = locationById.get(id);
      return {
        id, label: device._deviceId?._SerialNumber || id,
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

app.post("/analytics/api/cpes/:id/location", { preHandler: adminOnly }, async (request, reply) => {
  const id = String(request.params.id || "").slice(0, 512);
  const body = request.body || {};
  const cep = String(body.cep || "").replace(/\D/g, "");
  const state = String(body.state || "").trim().toUpperCase();
  const latitude = Number(body.latitude), longitude = Number(body.longitude);
  if (!id || !/^\d{8}$/.test(cep) || !/^[A-Z]{2}$/.test(state) || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return reply.code(400).send({ error: "Informe CPE, CEP válido, UF e coordenadas dentro dos limites." });
  }
  if (!historyAvailable()) return reply.code(503).send({ error: "Banco de histórico não configurado." });
  try {
    const exists = await database.collection("devices").findOne({ _id: id }, { projection: { _id: 1 } });
    if (!exists) return reply.code(404).send({ error: "CPE não encontrada no inventário GenieACS." });
    await saveCpeLocation(id, {
      cep,
      street: String(body.street || "").slice(0, 160),
      complement: String(body.complement || "").slice(0, 120),
      neighborhood: String(body.neighborhood || "").slice(0, 120),
      city: String(body.city || "").slice(0, 120),
      state, latitude, longitude
    }, request.analyticsSession.username);
    return { saved: true, deviceId: id };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível salvar a localização da CPE." });
  }
});

const CPE_LIST_COLUMNS = ["name", "id", "manufacturer", "model", "serial", "firmware", "hardware", "mac", "lastInform"];
const DEFAULT_CPE_LIST_COLUMNS = ["name", "manufacturer", "model", "firmware", "lastInform"];

app.get("/analytics/api/profile/cpe-list", async (request, reply) => {
  try {
    const preferences = await getCpeListProfile(request.analyticsSession.username);
    return { columns: preferences?.columns || DEFAULT_CPE_LIST_COLUMNS };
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
    await saveCpeListProfile(request.analyticsSession.username, { columns });
    return { saved: true, columns };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível salvar as colunas no perfil." });
  }
});

app.get("/analytics/api/inventory/device-facets", async (request, reply) => {
  try {
    const facets = await database.collection("devices").aggregate([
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

  await client.connect();
  const authUri = process.env.ANALYTICS_AUTH_URI || `mongodb://${encodeURIComponent(process.env.ANALYTICS_AUTH_USER)}:${encodeURIComponent(process.env.ANALYTICS_AUTH_PASSWORD)}@127.0.0.1:27017/${AUTH_DATABASE_NAME}?authSource=${AUTH_DATABASE_NAME}`;
  const authClient = new MongoClient(authUri, { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics-auth" });
  await authClient.connect();
  authDatabase = authClient.db(AUTH_DATABASE_NAME);
  await assertRuntimeMode(authDatabase);
  await ensureBootstrapAdmin(authDatabase);
  await ensureEnvironmentConnections(authDatabase);
  app.addHook("onClose", async () => { await authClient.close(); });
  database = client.db(OPERATIONAL_DATABASE);
  await initHistoryStore();
  if (historyAvailable()) {
    const firstCpuSample = setTimeout(() => collectCpeCpuSnapshots().catch(error => app.log.error({ err: error }, "Falha na coleta CPU CPE")), 10000);
    const cpuSampleTimer = setInterval(() => collectCpeCpuSnapshots().catch(error => app.log.error({ err: error }, "Falha na coleta CPU CPE")), cpuSampleIntervalMs());
    firstCpuSample.unref(); cpuSampleTimer.unref();
    app.addHook("onClose", async () => { clearTimeout(firstCpuSample); clearInterval(cpuSampleTimer); await closeHistoryStore(); });
    app.log.info({ intervalMinutes: Math.round(cpuSampleIntervalMs() / 60000), retentionDays: cpuSampleRetentionDays() }, "Histórico de CPU das CPEs habilitado");
  } else {
    app.log.warn("Histórico de CPU desabilitado: configure ANALYTICS_HISTORY_URL");
  }
  const selected = await authDatabase.collection("connections").findOne({ active: true });
  if (selected) {
    try {
      const selectedClient = new MongoClient(decryptValue(selected.uri), { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics" });
      await selectedClient.connect();
      await selectedClient.db(selected.database).command({ ping: 1 });
      activeOperationalClient = selectedClient;
      database = selectedClient.db(selected.database);
    } catch (error) { app.log.error({ err: error }, "Conexão operacional marcada como ativa indisponível; mantendo MONGODB_URI"); }
  }

  await app.listen({ port: PORT, host: HOST });

  const protocol = process.env.TLS_ENABLED === "false" ? "http" : "https";
  app.log.info(`Analytics API disponível em ${protocol}://${HOST}:${PORT}`);
} catch (error) {
  app.log.error(error);
  await client.close().catch(() => {});
  process.exit(1);
}
