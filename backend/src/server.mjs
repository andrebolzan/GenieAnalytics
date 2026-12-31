import {migrateCatalog,readCatalog,registerCatalog,classifier} from "./equipment-catalog.mjs";
import { identity, identityProjection, readFleet, firmwareMatrix, readSamples, summarize, dimensions, buckets } from "./fleet-summary.mjs";
import { canSendTask } from "./action-policy.mjs";
import { migrateNbi, checkPending } from "./nbi-audit.mjs";
import { nbiBase, registerNbi } from "./nbi-routes.mjs";
import { readPending, faultCode } from "./nbi-inventory.mjs";
import {registerDeviceArchive,archiveSerials,withInventoryLock} from './device-archive.mjs'
import { registerAddressImports } from './address-import.mjs'
import { postgresClient } from './history.mjs'
import { wifiAlert, lanSettings, localDevices, readHardware, sampleTime, sensorNames, cpuPaths, memoryPaths, readCpu, reasonPaths, temperaturePaths, normalizeWifiChannels, normalizeSiteSurvey } from "./telemetry.mjs";
import { registerClientsRoute } from "./clients-route.mjs";
import { scanSerials, serialSummary } from "./serial-inventory.mjs";
import { runInventoryCycle } from "./collector.mjs";
import { eligibleSerial, readUptime, uptimePaths } from "./uptime.mjs";
import { trafficProjection, trafficSamples } from "./traffic.mjs";
import { devicePagePipeline, inventoryMetrics, opticalRx, radioProjection } from "./inventory-metrics.mjs";
import { centerChannel, calculateWifiScore, normalizeWifiClients, recommendWifiChannels } from "./wifi-score.mjs";
import Fastify from "fastify";
import { readFileSync, statfsSync } from "node:fs";
import os from "node:os";
import { randomBytes, randomUUID, scryptSync, createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { MongoClient } from "mongodb";

const httpsOptions = process.env.TLS_ENABLED === "false" ? {} : {
  https: {
    key: readFileSync(process.env.TLS_KEY_PATH || "/etc/letsencrypt/live/acs.fixfibra.net.br/privkey.pem"),
    cert: readFileSync(process.env.TLS_CERT_PATH || "/etc/letsencrypt/live/acs.fixfibra.net.br/fullchain.pem")
  }
};
const app = Fastify({ logger: true, ...httpsOptions });


import { registerBackups } from "./backups.mjs";
import { createConnection } from "node:net";
import { installAuth, revokeGroupSessions, loggedUsers, revokeSessions } from "./auth.mjs";
import { getTraffic, recordTraffic, captureCpeSnapshot, closeHistoryStore, compareCpeSnapshot, dnsRetentionDays, cpuSampleIntervalMs, cpuSampleRetentionDays, cpeDiffRetentionDays, deleteSavedReport, getCpeChanges, getCpeCurrentState, getCpeHardwareHistory, getCpeLifecycle, getCpeLifecycleSummary, getCpeListProfile, getCpeLocations, getCpeLocationsForSerials, getCpeLoginHistory, getCpeNeighbors, getCpeReboots, getCpeSnapshots, getCpeStabilitySummary, getCpeTimeline, getCpeWifiChannelHistory, getCpeWifiClients, getCpeWifiSiteSurvey, getCpeWifiSummary, getCpuSamples, historyAvailable, initHistoryStore, listSavedReports, markCpesMissingFromInventory, pingHistoryStore, purgeOldHistoryData, recordCpuSample, sanitizeSnapshotFields, saveCpeListProfile, saveCpeLocation, saveReport } from "./history.mjs";
import { mapPermissions, groupFields, accountGroup, activateMongoConnection, activeMongoConnection, controlMigrationComplete, createAppUser, deleteMongoConnection, ensureQaAdminProfile, ensureQaAttendanceUser, getAppSetting, getMapAclRows, getMongoConnection, getUserDeviceProfile, getUserResourceAcl, initializeControlStore, insertMongoConnection, listAppUsers, listMongoConnections, resetAppUserPassword, saveAppSetting, saveUserResourceAcl, updateAppUser, updateAppUserPassword, updateMongoConnection } from "./control.mjs";

const PORT = Number(process.env.PORT || 3080);
const HOST = process.env.HOST || "0.0.0.0";
const CPE_ONLINE_MINUTES = Math.max(10, Math.min(1440, Number(process.env.CPE_ONLINE_MINUTES || 180)));
const APP_MODE = process.env.APP_MODE || "production";
const OPERATIONAL_DATABASE = process.env.MONGODB_DATABASE || "genieacs";
const URI = process.env.MONGODB_URI;

function validateModeConfiguration() {
  if (!["production", "qa"].includes(APP_MODE)) throw new Error("APP_MODE deve ser production ou qa");
  const history = new URL(process.env.ANALYTICS_HISTORY_URL);
  if (APP_MODE === "qa") {
    if (history.hostname !== "history-db" || history.pathname !== "/genieanalytics_history_qa" ||
        OPERATIONAL_DATABASE !== "genieacs_qa" || process.env.MONGODB_URI_2 ||
        process.env.ANALYTICS_AUTH_URI || process.env.ANALYTICS_LEGACY_CONTROL_URI ||
        process.env.GENIEACS_NBI_URL) throw new Error("QA exige bancos isolados e NBI desligada");
    validateConnectionUri(URI);
  } else if ([OPERATIONAL_DATABASE, process.env.MONGODB_DATABASE_2, history.pathname]
      .some(name => /_(qa|dev)$/i.test(name || ""))) {
    throw new Error("PRD exige bases de produção");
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
let activeUri = URI;

let database;
let primarySource = true;
const baseFor = () => primarySource ? nbiBase(process.env.GENIEACS_NBI_URL) : null;
const startedAt = Date.now();
const collectorStatus = {
  state: "idle", lastStartedAt: null, lastFinishedAt: null, lastCompleteAt: null,
  lastFailureCount: 0, lastFailedCpes: 0, lastScanned: 0
};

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
  if (APP_MODE === "qa" && !/^mongodb:\/\/[^@/]+@mongo:27017\/genieacs_qa$/.test(uri || "")) {
    throw new Error("QA permite apenas mongo:27017/genieacs_qa");
  }
}

async function allowRemoteActions(request) {
  const session = request.analyticsSession;
  return canSendTask(APP_MODE, baseFor(), session.role,
    session.role === "admin" ? null : await requestDeviceProfile(request));
}

async function adminOnly(request, reply) {
  if (request.analyticsSession?.role !== "admin") return reply.code(403).send({ error: "Acesso restrito a administradores." });
}

async function requestDeviceProfile(request) {
  if (request.analyticsSession?.authSource === "genieacs") {
    return request.analyticsSession.deviceProfile || "atendimento";
  }
  return getUserDeviceProfile(request.analyticsSession.username);
}

async function mapReadAccess(request, reply) {
  if (request.analyticsSession?.role === "admin") return;
  const acl = await mapPermissions(request.analyticsSession);
  if (!acl.canRead) return reply.code(403).send({ error: "Seu perfil não tem permissão para consultar o mapa." });
}

async function mapWriteAccess(request, reply) {
  if (request.analyticsSession?.role === "admin") return;
  if (await requestDeviceProfile(request) === "atendimento") return reply.code(403).send({ error: "O perfil Atendimento não pode editar localizações." });
  const acl = await mapPermissions(request.analyticsSession);
  if (!acl.canWrite) return reply.code(403).send({ error: "Seu perfil não tem permissão para editar localizações." });
}

async function technicalProfileOnly(request, reply) {
  if (request.analyticsSession?.role === "admin") return;
  const profile = await requestDeviceProfile(request);
  if (!["gerencia","redes"].includes(profile)) return reply.code(403).send({ error: "O perfil Atendimento não tem acesso às listas completas do GenieACS." });
}

async function attendanceSearchOnly(request, reply) {
  if (request.analyticsSession?.role === "admin") return;
  const profile = await requestDeviceProfile(request);
  if (profile !== "atendimento") return reply.code(403).send({ error: "Esta consulta está disponível para o perfil Atendimento." });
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

installAuth(app, {
  findGenieacsUser: username => database.collection("users").findOne(
    { _id: username },
    { projection: { password: 1, salt: 1, roles: 1 } }
  )
});

async function activeFilter(){
  const excluded=historyAvailable()?await archiveSerials(postgresClient()):[]
  return excluded.length?{'_deviceId._SerialNumber':{$nin:excluded}}:{}
}

registerDeviceArchive(app,{
  sql:postgresClient,adminOnly,db:()=>database,withLock:withInventoryLock,mapPermissions,
  async inventoryRow(sn){
    const collection=database.collection('devices')
    const docs=await collection.find({'_deviceId._SerialNumber':sn},{projection:inventoryListConfig.devices.projection,maxTimeMS:15000}).limit(2).toArray()
    if(docs.length!==1)return null
    const [metrics]=await inventoryMetrics(collection,docs,INVENTORY_RADIOS,safeCpeDetails,CPE_ONLINE_MINUTES)
    return {genieacsId:String(docs[0]._id),item:{...inventoryListRow('devices',docs[0]),...metrics}}
  }
})


app.get("/analytics/api/admin/users", { preHandler: adminOnly }, async () => {
  return (await listAppUsers()).map(user=>({...user,group:accountGroup(user.role,user.deviceProfile)}));
});

app.post("/analytics/api/admin/users", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.body?.username || "").trim().toLowerCase();
  const password = String(request.body?.password || "");
  const fields=groupFields(request.body?.group ?? (request.body?.role==="admin" ? "admin" : "atendimento"));
  if (!fields) return reply.code(400).send({error:"Grupo inválido."});
  if (!/^[a-z0-9_-]{3,40}$/.test(username) || password.length < 8 || password.length > 256) return reply.code(400).send({ error: "Informe usuário válido e senha provisória com pelo menos 8 caracteres." });
  const created = await createAppUser({ username, ...passwordFields(password), ...fields, createdBy: request.analyticsSession.username });
  if (!created) return reply.code(409).send({ error: "Este usuário já existe." });
  return reply.code(201).send({ created: true, username });
});

app.patch("/analytics/api/admin/users/:username", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.params.username).toLowerCase();
  const {active,role,group}=request.body || {};
  if ((active!==undefined && typeof active!=="boolean") ||
      (role!==undefined && !["admin","viewer"].includes(role)) ||
      (group!==undefined && (!groupFields(group) || role!==undefined)) ||
      (active===undefined && role===undefined && group===undefined)) return reply.code(400).send({error:"Grupo ou estado inválido."});
  const fields=group!==undefined ? groupFields(group) : {role};
  const updated=await updateAppUser(username,{active,...fields},request.analyticsSession.username);
  if (updated.lastAdmin) return reply.code(400).send({error:"Mantenha ao menos um administrador ativo."});
  if (!updated.found) return reply.code(404).send({ error: "Usuário não encontrado." });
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

app.get("/analytics/api/admin/groups",{preHandler:adminOnly},async()=>({external:await getAppSetting("genieacs_groups") || []}));
app.put("/analytics/api/admin/groups",{preHandler:adminOnly},async(req,reply)=>{
  const {external,confirm}=req.body||{};
  if (confirm!==true || !Array.isArray(external) || external.some(g=>!["redes","gerente"].includes(g)))
    return reply.code(400).send({error:"Confirme os grupos do GenieACS."});
  await saveAppSetting("genieacs_groups",[...new Set(external)],req.analyticsSession.username);
  revokeGroupSessions();
  return {saved:true};
});
app.get("/analytics/api/admin/acl/map", { preHandler: adminOnly }, async () => ({
  users:await getMapAclRows(),
  groups:await Promise.all(["redes","gerente"].map(async group=>({group,...await getUserResourceAcl("@group:"+group,"map")})))
}));
app.put("/analytics/api/admin/acl/map/groups/:group",{preHandler:adminOnly},async(req,reply)=>{
  const {group}=req.params;
  const {canRead,canWrite,confirm}=req.body||{};
  if (!["redes","gerente"].includes(group) || typeof canRead!=="boolean" || typeof canWrite!=="boolean" ||
      confirm!==true || (canWrite && !canRead)) return reply.code(400).send({error:"Confirme o grupo e as permissões do mapa."});
  await saveUserResourceAcl("@group:"+group,"map",{canRead,canWrite},req.analyticsSession.username);
  return {saved:true};
});

app.put("/analytics/api/admin/acl/map/:username", { preHandler: adminOnly }, async (request, reply) => {
  const username = String(request.params.username || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{3,40}$/.test(username)) return reply.code(400).send({ error: "Usuário inválido." });
  if (request.body?.inherit!==true && (typeof request.body?.canRead!=="boolean" || typeof request.body?.canWrite!=="boolean"))
    return reply.code(400).send({error:"Permissões inválidas."});
  const canWrite = Boolean(request.body?.canWrite);
  const canRead = canWrite || Boolean(request.body?.canRead);
  const target = (await listAppUsers()).find(user => user.username === username);
  if (!target) return reply.code(404).send({ error: "Usuário não encontrado." });
  if (target.role === "admin") return reply.code(400).send({ error: "Administradores já têm acesso completo ao mapa." });
  if (request.body?.inherit===true) {
    await postgresClient()`DELETE FROM app_acl WHERE username=${username} AND resource='map'`;
    return {inherited:true};
  }
  if (target.deviceProfile==="atendimento" && canRead) return reply.code(400).send({error:"Atendimento não tem acesso ao mapa."});
  await saveUserResourceAcl(username, "map", { canRead, canWrite }, request.analyticsSession.username);
  return { username, canRead, canWrite };
});

const geniePorts = {CWMP:7547,NBI:7557,FS:7567,UI:3000};
async function monitorGenie(name) {
  const service={id:"genieacs-"+name.toLowerCase(),name:"GenieACS · "+name,group:"GenieACS"};
  const port=Number(process.env[`GENIEACS_${name}_PORT`] || geniePorts[name]);
  if (APP_MODE!=="production" || !Number.isInteger(port) || port<1 || port>65535)
    return {...service,status:"not-monitored",detail:"Sonda local desativada ou porta inválida."};
  return new Promise(resolve=>{
    const socket=createConnection({host:"127.0.0.1",port});
    const end=up=>{
      socket.destroy();
      resolve({...service,status:up?"up":"down",detail:`TCP local ${port} · ${up?"aceitou conexão":"sem resposta"}.`});
    };
    socket.setTimeout(1500,()=>end(false));
    socket.once("connect",()=>end(true));
    socket.once("error",()=>end(false));
  });
}

app.get("/analytics/api/admin/services", { preHandler: adminOnly }, async (request) => {
  const [mongoState, postgresState] = await Promise.all([
    (async () => {
      try {
        if (!database) throw new Error("not initialized");
        await database.command({ ping: 1 });
        return { status: "up", detail: `Banco operacional ${database.databaseName} respondeu ao ping.` };
      } catch {
        return { status: "down", detail: "O banco operacional do GenieACS não respondeu ao ping." };
      }
    })(),
    (async () => {
      try {
        if (!historyAvailable()) throw new Error("not configured");
        await pingHistoryStore();
        return { status: "up", detail: "O PostgreSQL do GenieAnalytics respondeu ao ping." };
      } catch {
        return { status: "down", detail: "O PostgreSQL do GenieAnalytics não respondeu ao ping." };
      }
    })()
  ]);

  request.log.debug({ mongo: mongoState.status, postgres: postgresState.status }, "Admin service status checked");
  return {
    checkedAt: new Date().toISOString(),
    services: [
      { id: "postgresql", name: "PostgreSQL", group: "Banco de dados", ...postgresState },
      { id: "genieacs-mongodb", name: "MongoDB · GenieACS", group: "Banco de dados", ...mongoState },
      { id: "nginx-proxy", name: "Nginx · proxy web", group: "Plataforma", status: "not-monitored", detail: "A interface web está carregada, mas esta instalação não fornece uma sonda separada para o processo Nginx." },
      ...await Promise.all(Object.keys(geniePorts).map(monitorGenie)),
      { id: "docker-engine", name: "Docker Engine", group: "Plataforma", status: "not-monitored", detail: "O container não tem acesso ao socket ou a uma API de monitoramento do Docker." }
    ]
  };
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
  application: "GenieACS Analytics", version: "0.21.0-rc.9", startedAt: new Date(startedAt).toISOString(),
  nodeVersion: process.version, activeDatabase: database.databaseName, runtimeMode: APP_MODE,
  historyStore: "PostgreSQL",
  accessMode: "read-only queries"
}));

app.get("/analytics/api/sessions",{preHandler:technicalProfileOnly},async (_,reply)=>{
  reply.header("Cache-Control","no-store");
  return loggedUsers();
});

let opticalEnabled=false;
async function applicationSettings() {
  const settings=await getAppSetting("application");
  return {opticalEnabled:settings?.opticalEnabled===true,siteName:settings?.siteName || "GenieACS Analytics",refreshSeconds:settings?.refreshSeconds || 60,
    timezone:settings?.timezone || "America/Sao_Paulo"};
}

registerBackups(app,{adminOnly,settings:applicationSettings,mode:APP_MODE,
  mongo:()=>({database:database.databaseName,uri:activeUri})});

app.get("/analytics/api/admin/settings", { preHandler: adminOnly }, applicationSettings);

app.put("/analytics/api/admin/settings", { preHandler: adminOnly }, async (request, reply) => {
  const refreshSeconds = Number(request.body?.refreshSeconds);
  const siteName = String(request.body?.siteName || "").trim().slice(0, 80);
  const timezone = String(request.body?.timezone || "America/Sao_Paulo").slice(0, 60);
  let validTimezone = true;
  try { new Intl.DateTimeFormat("pt-BR", { timeZone: timezone }).format(); } catch { validTimezone = false; }
  if (!siteName || !Number.isInteger(refreshSeconds) || refreshSeconds < 15 || refreshSeconds > 3600 || !validTimezone) return reply.code(400).send({ error: "Configuração inválida." });
  const value = { siteName, refreshSeconds, timezone, opticalEnabled:request.body?.opticalEnabled===undefined ? opticalEnabled : request.body.opticalEnabled===true };
  await saveAppSetting("application", value, request.analyticsSession.username);
  configureOptics(value.opticalEnabled);
  return value;
});

let fleetCache;
async function fleetRows(fresh = false) {
  const source = database;
  const filter = await activeFilter();
  const exclusions=JSON.stringify(filter);
  if (fresh || fleetCache?.source !== source || fleetCache.exclusions!==exclusions || fleetCache.until <= Date.now()) {
    const result = readFleet(source.collection("devices"),filter);
    fleetCache = {source, exclusions, result, until:Date.now()+45000};
    result.catch(()=>{ if (fleetCache?.result===result) fleetCache=null; });
  }
  const rows=await fleetCache.result;
  if (source!==database) throw Object.assign(new Error("Conexão alterada. Repita a consulta."),{statusCode:409});
  return rows.map(row=>({...row}));
}

registerCatalog(app,{sql:postgresClient,fleet:fleetRows,profile:requestDeviceProfile});
async function classifiedFleet() {
  const [catalog,rows] = await Promise.all([readCatalog(postgresClient()),fleetRows()]);
  const classify=classifier(catalog);
  return rows.map(row=>Object.assign(row,classify(row)));
}

async function getCpeFirmwareInventory(recommendations) {
  return firmwareMatrix(await fleetRows(),recommendations);
}

app.get("/analytics/api/dashboard", { preHandler:technicalProfileOnly }, async (request,reply)=>{
  const { dimension="manufacturer", selection="" } = request.query;
  if (!dimensions.includes(dimension) || typeof selection!=="string" || selection.length>600)
    return reply.code(400).send({error:"Agrupamento inválido."});
  const geo = (await mapPermissions(request.analyticsSession)).canRead;
  const interval = cpuSampleIntervalMs();
  const [rows,metrics,rec] = await Promise.all([classifiedFleet(),readSamples(postgresClient(),interval,geo),getAppSetting("firmware_recommendations")]);
  const matrix = firmwareMatrix(rows,rec || []);
  return { ...summarize(rows,metrics,{dimension,selection,geo,onlineMinutes:CPE_ONLINE_MINUTES,interval}),matrix };
});

function normalizeFirmwareRecommendations(input) {
  if (!Array.isArray(input) || input.length > 2000) throw new Error("A lista de recomendações é inválida.");
  const seen = new Set();
  return input.map(item => {
    const manufacturer = String(item?.manufacturer || "").trim().slice(0, 120);
    const model = String(item?.model || "").trim().slice(0, 120);
    const hardware = String(item?.hardware || "").trim().slice(0, 120);
    const version = String(item?.version || "").trim().slice(0, 120);
    if (!manufacturer || !model || !version) throw new Error("Fabricante, modelo e firmware recomendado são obrigatórios.");
    const key = JSON.stringify([manufacturer,model,hardware]);
    if (seen.has(key)) throw new Error("Há mais de uma recomendação para o mesmo fabricante e modelo.");
    seen.add(key);
    return { manufacturer, model, hardware, version };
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
  activeUri=uri;
  database = nextClient.db(item.database_name);
  primarySource = uri === URI && item.database_name === OPERATIONAL_DATABASE;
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
      collection: { ...collectorStatus },
      timestamp: new Date().toISOString()
    };
  } catch {
    reply.code(503);
    return {
      status: "error",
      database: "unavailable",
        history: "unavailable",
        collection: { ...collectorStatus }
    };
  }
});

app.get("/analytics/api/settings", applicationSettings);

app.get("/analytics/api/overview", async (request, reply) => {
  try {
    const [devices, tasks, faults, virtualParameters] =
      await Promise.all([
        database.collection("devices").countDocuments(await activeFilter()),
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
      ...identityProjection, _tags: 1,
      "VirtualParameters.vLoginPPPoE._value": 1,
      "VirtualParameters.vIP_WAN._value": 1,
      "VirtualParameters.vSinal_RX._value": 1,
      "Device.PPP.Interface.1.Username._value": 1,
      "Device.PPP.Interface.1.IPCP.IPCPAddress._value": 1,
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
    projection: { _id: 1, device: 1, channel: 1, timestamp: 1, code: 1, retries: 1 },
    searchFields: ["_id", "device", "channel", "code"],
    sort: { timestamp: -1, _id: -1 }
  },
  virtualParameters: {
    collection: "virtualParameters",
    projection: { _id: 1 },
    searchFields: ["_id"],
    sort: { _id: 1 }
  }
};

inventoryListConfig.devices.searchFields.push(...Object.keys(inventoryListConfig.devices.projection)
  .filter(path => /\.(Username|MACAddress|ExternalIPAddress|IPCPAddress|vLoginPPPoE|vIP_WAN|Manufacturer|ProductClass)\._value$/.test(path)));

const REPORT_CATALOG = {
  devices: {
    label: "CPEs",
    fields: ["id", "title", "manufacturer", "model", "brand", "commercialModel", "platform", "submodel", "groups", "labels", "life", "approval", "firmware", "hardware", "mac", "login", "wanIp", "lastInform"],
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
  brand:"Marca comercial",commercialModel:"Modelo comercial",platform:"Plataforma de hardware",submodel:"Submodelo",
  groups:"Grupos",labels:"Tags do Analytics",life:"Ciclo de vida",approval:"Homologação",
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
  let rows;
  if (catalog.uniqueSerial) {
    // Reject duplicates before applying any filter. Aggregate the entire selection before pagination.
    const docs = await database.collection(config.collection).aggregate([
      {$match:await activeFilter()}, ...devicePagePipeline(catalog.projection,filter,1,1).slice(0,-1)
    ],{maxTimeMS:30000}).toArray();
    const classify=classifier(await readCatalog(postgresClient()));
    rows=docs.map(doc=>{
      const original=identity(doc);
      return {...inventoryListRow("devices",doc),...classify(original),manufacturer:original.manufacturer,model:original.model};
    });
  } else {
    const docs = await database.collection(config.collection).find(filter,{projection:catalog.projection,maxTimeMS:15000}).sort(catalog.sort).limit(maxRows+1).toArray();
    rows=docs.map(doc=>inventoryListRow(definition.dataset,doc));
  }
  const direction = definition.direction === "asc" ? 1 : -1;
  const compare=(a,b)=>String(a ?? "").localeCompare(String(b ?? ""),"pt-BR",{numeric:true})*direction;
  let columns = definition.fields, output, overlap=false;
  if (definition.groupBy) {
    const field=definition.groupBy;
    const grouped=buckets(rows,field);
    overlap=rows.some(r=>Array.isArray(r[field]) && r[field].length>1);
    output=grouped.map(([name,group])=>({[field]:name,count:group.length})).sort((a,b)=>compare(a[field],b[field]));
    columns=[field,"count"];
  } else {
    rows.sort((a,b)=>compare(a[definition.sortBy],b[definition.sortBy]));
    output=rows.slice(0,maxRows+1).map(row=>Object.fromEntries(columns.map(field=>[field,Array.isArray(row[field])?row[field].join(" · "):row[field] ?? ""])));
  }
  return { rows:output.slice(0,maxRows), columns, overlap, uniqueDevices:catalog.uniqueSerial ? rows.length : undefined,
    truncated:output.length>maxRows || (!catalog.uniqueSerial && rows.length>maxRows) };
}

function reportCsvValue(value) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

app.get("/analytics/api/reports/catalog", { preHandler: technicalProfileOnly }, async () => ({
  source: definition.dataset==="devices" ? "GenieACS e catálogo do Analytics" : "GenieACS",
  generatedAt: new Date().toISOString(),
  datasets: Object.entries(REPORT_CATALOG).map(([id, value]) => ({ id, label: value.label, fields: value.fields.map(field => ({ id: field, label: REPORT_FIELD_LABELS[field] || field })) }))
}));

app.get("/analytics/api/reports", { preHandler: technicalProfileOnly }, async request => ({ items: await listSavedReports(request.analyticsSession.username) }));

app.post("/analytics/api/reports/preview", { preHandler: technicalProfileOnly }, async (request, reply) => {
  let definition;
  try { definition = normalizeReportDefinition(request.body); }
  catch (error) { return reply.code(400).send({ error: error.message }); }
  try {
    const result = await queryReportRows(definition);
    return { ...result, definition, source: definition.dataset==="devices" ? "GenieACS e catálogo do Analytics" : "GenieACS", generatedAt: new Date().toISOString(), fieldLabels: REPORT_FIELD_LABELS };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "A consulta excedeu o limite ou não pôde ser executada no inventário." });
  }
});

app.post("/analytics/api/reports", { preHandler: technicalProfileOnly }, async (request, reply) => {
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

app.delete("/analytics/api/reports/:id", { preHandler: technicalProfileOnly }, async (request, reply) => {
  if (!await deleteSavedReport(String(request.params.id).slice(0, 64), request.analyticsSession.username)) return reply.code(404).send({ error: "Relatório salvo não encontrado." });
  return { deleted: true };
});

app.post("/analytics/api/reports/export.csv", { preHandler: technicalProfileOnly }, async (request, reply) => {
  let definition;
  try { definition = normalizeReportDefinition(request.body); }
  catch (error) { return reply.code(400).send({ error: error.message }); }
  try {
    const result = await queryReportRows(definition, Math.min(5000, definition.limit));
    if (result.uniqueDevices!=null) reply.header("X-Unique-Devices",String(result.uniqueDevices));
    reply.header("X-Overlapping-Groups",String(result.overlap));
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
    const wanIp = value("VirtualParameters.vIP_WAN._value") || value("Device.PPP.Interface.1.IPCP.IPCPAddress._value") || value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress._value") || value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress._value") || "";
    const login = value("VirtualParameters.vLoginPPPoE._value") || value("Device.PPP.Interface.1.Username._value") || value("InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username._value") || "";
    const tags = Array.isArray(document._tags) ? [...new Set(document._tags.filter(tag => typeof tag === "string").map(tag => tag.trim()).filter(Boolean))] : [];
    return { id: serial || id, name: serial || id, title: serial || id, subtitle: `${manufacturer} · ${model}`, meta: `${firmware} · Último inform: ${date(document._lastInform) || "não informado"}`, manufacturer, model, serial: serial || "", firmware, hardware: hardware || "", mac: mac || "", wanIp, login, tags, lastInform: date(document._lastInform) };
  }
  if (kind === "tasks") {
    return { id, title: document.name || "Task sem tipo", subtitle: `CPE: ${document.device || "não informada"}`, meta: `Criada: ${date(document.timestamp) || "data não informada"}${document.expiry ? ` · Expira: ${date(document.expiry)}` : ""}` };
  }
  if (kind === "faults") {
    const summary = faultCode(document) || "Falha sem código";
    return { id, title: String(summary).slice(0, 180), subtitle: `CPE: ${document.device || "não informada"} · Canal: ${document.channel || "não informado"}`, meta: `Código: ${faultCode(document) || "não informado"} · ${date(document.timestamp) || "data não informada"}${document.retries == null ? "" : ` · Tentativas: ${document.retries}`}` };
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

const CPE_SAFE_PARAMETER_PATHS = new Set([
  "VirtualParameters.vLoginPPPoE", "VirtualParameters.vIP_WAN", "VirtualParameters.vSinal_RX",
  ...uptimePaths,
  "InternetGatewayDevice.DeviceInfo.Manufacturer","InternetGatewayDevice.DeviceInfo.ProductClass","InternetGatewayDevice.DeviceInfo.SerialNumber","InternetGatewayDevice.DeviceInfo.SoftwareVersion","InternetGatewayDevice.DeviceInfo.HardwareVersion",
  "Device.DeviceInfo.Manufacturer","Device.DeviceInfo.ProductClass","Device.DeviceInfo.SerialNumber","Device.DeviceInfo.SoftwareVersion","Device.DeviceInfo.HardwareVersion","Device.DeviceInfo.MACAddress",
  ...cpuPaths, ...memoryPaths, ...temperaturePaths, ...sensorNames,
  "InternetGatewayDevice.LANDevice.1.Hosts.HostNumberOfEntries","Device.Hosts.HostNumberOfEntries",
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
  for (const field of ["SSID","BSSID","Channel","SignalStrength","OperatingChannelBandwidth"])
    CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.WiFi.NeighboringWiFiDiagnostic.Result.${i}.${field}`);
  for (const field of ["SSID","BSSID","Channel","SignalStrength","OperatingChannelBandwidth","BeaconPeriod","Noise"]) CPE_SAFE_PARAMETER_PATHS.add(`${result}.${field}`);
}
for (let index = 1; index <= 64; index++) {
  const tr181Host = `Device.Hosts.Host.${index}`;
  const igdHost = `InternetGatewayDevice.LANDevice.1.Hosts.Host.${index}`;
  for (const field of ["MACAddress","Layer2Interface","X_HW_RSSI"]) CPE_SAFE_PARAMETER_PATHS.add(`${igdHost}.${field}`);
  for (const field of ["IPv6Address","AddressSource","LeaseTimeRemaining"]) CPE_SAFE_PARAMETER_PATHS.add(`${igdHost}.${field}`);
  for (const field of ["Layer2Interface","IPv6Address.1.IPAddress","AddressSource","LeaseTimeRemaining"]) CPE_SAFE_PARAMETER_PATHS.add(`${tr181Host}.${field}`);
  CPE_SAFE_PARAMETER_PATHS.add(`Device.DHCPv4.Server.Pool.1.Client.${index}.IPv4Address.1.IPAddress`);
  for (const field of ["IPAddress","PhysAddress","HostName","Active","InterfaceType","LeaseTime"]) {
    CPE_SAFE_PARAMETER_PATHS.add(`${tr181Host}.${field}`);
    CPE_SAFE_PARAMETER_PATHS.add(`${igdHost}.${field}`);
  }
  const dhcpClient = `Device.DHCPv4.Server.Pool.1.Client.${index}`;
  for (const field of ["IPAddress","Chaddr","Hostname","Active","LeaseTimeRemaining"]) CPE_SAFE_PARAMETER_PATHS.add(`${dhcpClient}.${field}`);
}
for (const field of ["DHCPServerEnable","MinAddress","MaxAddress","SubnetMask","DHCPLeaseTime","IPInterface.1.IPInterfaceIPAddress","IPInterface.1.IPInterfaceSubnetMask"])
  CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.${field}`);
for (const field of ["Enable","Interface","MinAddress","MaxAddress","SubnetMask","LeaseTime"])
  CPE_SAFE_PARAMETER_PATHS.add(`Device.DHCPv4.Server.Pool.1.${field}`);
for (let ap = 1; ap <= 8; ap++) {
  for (const field of ["SSID","LowerLayers"]) CPE_SAFE_PARAMETER_PATHS.add(`Device.WiFi.SSID.${ap}.${field}`);
  CPE_SAFE_PARAMETER_PATHS.add(`Device.WiFi.Radio.${ap}.OperatingFrequencyBand`);
  CPE_SAFE_PARAMETER_PATHS.add(`Device.WiFi.AccessPoint.${ap}.AssociatedDeviceNumberOfEntries`);
  for (const field of ["TotalAssociations","AutoChannelEnable","ChannelsInUse","OperatingChannelBandwidth","CurrentOperatingChannelBandwidth"])
    CPE_SAFE_PARAMETER_PATHS.add(`InternetGatewayDevice.LANDevice.1.WLANConfiguration.${ap}.${field}`);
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
    for (const field of ["AssociatedDeviceMACAddress","AssociatedDeviceIPAddress","X_HW_RSSI","X_HW_TxRate","X_HW_RxRate"]) CPE_SAFE_PARAMETER_PATHS.add(`${igdClient}.${field}`);
    for (const field of ["MACAddress","IPAddress","SignalStrength","X_RSSI","LastDataDownlinkRate","LastDataUplinkRate","Active","AuthenticationState"]) {
      CPE_SAFE_PARAMETER_PATHS.add(`${tr181Client}.${field}`);
      CPE_SAFE_PARAMETER_PATHS.add(`${igdClient}.${field}`);
    }
  }
}

const INVENTORY_RADIOS = radioProjection(CPE_SAFE_PARAMETER_PATHS);
const CPE_DETAIL_PROJECTION = { ...identityProjection, _id: 1, _lastInform: 1, _tags: 1, "_deviceId._Manufacturer": 1, "_deviceId._ProductClass": 1, "_deviceId._SerialNumber": 1, "_deviceId._OUI": 1 };
for (const path of CPE_SAFE_PARAMETER_PATHS) CPE_DETAIL_PROJECTION[`${path}._value`] = 1;
for (const path of reasonPaths) CPE_DETAIL_PROJECTION[`${path}._value`] = 1;
for (const path of CPE_SAFE_PARAMETER_PATHS)
  if (/\.(?:MACAddress|AssociatedDeviceMACAddress|PhysAddress|Active|Chaddr|Channel|ChannelsInUse|TotalAssociations|AssociatedDeviceNumberOfEntries|SignalStrength|X_RSSI|X_HW_RSSI|vSinal_RX)$/.test(path)) CPE_DETAIL_PROJECTION[path+"._timestamp"]=1;
for (const path of [...uptimePaths,...cpuPaths, ...memoryPaths, ...temperaturePaths, ...reasonPaths]) CPE_DETAIL_PROJECTION[`${path}._timestamp`] = 1;

function configureOptics(enabled) {
  opticalEnabled=enabled;
  const path="VirtualParameters.vSinal_RX";
  for (const projection of [CPE_DETAIL_PROJECTION,inventoryListConfig.devices.projection]) {
    if (enabled) projection[path+"._value"]=1;
    else delete projection[path+"._value"];
  }
  if (!enabled) delete CPE_DETAIL_PROJECTION[path+"._timestamp"];
  else CPE_DETAIL_PROJECTION[path+"._timestamp"]=1;
}

function safeCpeDetails(document, collector = false) {
  const entries = leafValues(document);
  const values = entries.filter(item => CPE_SAFE_PARAMETER_PATHS.has(item.path));
  const find = (pattern) => values.find(item => pattern.test(item.path))?.value ?? null;
  const { cpu, cpuStatus } = readCpu(values, Date.now(), cpuSampleIntervalMs());
  const now=Date.now(), interval=cpuSampleIntervalMs();
  const hardwareMetrics=readHardware(values,now,interval);
  const {ramUsedPercent,temperatureC}=hardwareMetrics;
  const uptime=readUptime(values);
  const uptimeAt=sampleTime(values.find(x=>x.path===uptime.uptimeMetric?.path)?.timestamp,now);
  if (uptime.uptimeMetric) uptime.uptimeMetric.timestamp=uptimeAt;
  const serial = document._deviceId?._SerialNumber || find(/(?:^|\.)(?:SerialNumber|Serial)(?:\.|$)/i);
  const manufacturer = document._deviceId?._Manufacturer || find(/(?:^|\.)(?:Manufacturer)(?:\.|$)/i);
  const model = document._deviceId?._ProductClass || find(/(?:^|\.)(?:ProductClass|ModelName)(?:\.|$)/i);
  const firmware = find(/(?:^|\.)(?:SoftwareVersion|FirmwareVersion)(?:\.|$)/i);
  const hardware = find(/(?:^|\.)(?:HardwareVersion)(?:\.|$)/i);
  const loginEntry = values.find(item => /(?:^|\.)(?:Username)(?:\.|$)/i.test(item.path) && String(item.value || "").trim()) ||
    values.find(item => item.path === "VirtualParameters.vLoginPPPoE" && String(item.value || "").trim());
  const pppIpEntry = values.find(item => /(?:ExternalIPAddress|IPCPAddress)$/i.test(item.path) && String(item.value || "").trim());
  let wanIp = values.find(item => item.path === "VirtualParameters.vIP_WAN" && String(item.value || "").trim())?.value ||
    values.find(item => /WAN(?:IP|PPP)Connection\.\d+\.ExternalIPAddress$/i.test(item.path) && String(item.value || "").trim())?.value || pppIpEntry?.value || null;
  if (!wanIp) {
    for (let index = 1; index <= 8; index++) {
      const name = values.find(item => item.path === `Device.IP.Interface.${index}.Name`)?.value;
      const lowerLayers = values.find(item => item.path === `Device.IP.Interface.${index}.LowerLayers`)?.value;
      if (!/wan/i.test(String(name || "")) && !/Device\.PPP\.Interface\./i.test(String(lowerLayers || ""))) continue;
      wanIp = values.find(item => item.path.startsWith(`Device.IP.Interface.${index}.IPv4Address.`) && item.path.endsWith(".IPAddress"))?.value || null;
      if (wanIp) break;
    }
  }
  const macEntry = values.find(item => /(?:^|\.)(?:MACAddress|PhysAddress)$/i.test(item.path) && !/AssociatedDevice|Hosts\.Host|DHCPv4/.test(item.path));
  const tags = Array.isArray(document._tags) ? [...new Set(document._tags.filter(tag => typeof tag === "string").map(tag => tag.trim()).filter(Boolean))] : [];
  const optical=opticalEnabled && values.find(item=>item.path==="VirtualParameters.vSinal_RX");
  const opticalAt=sampleTime(optical?.timestamp,now);
  const opticalRxDbm=opticalAt && now-Date.parse(opticalAt)<=interval*2 ? opticalRx(optical.value) : null;
  const dnsValues = values.filter(item => /(?:DNSServer\d*|\.DNSServer|\.DNSServers)$/i.test(item.path) && String(item.value || "").trim());
  const safeFields = {
    "Identity.Manufacturer": manufacturer || "",
    "Identity.Model": model || "",
    "Identity.SerialNumber": serial || "",
    "Identity.Firmware": firmware || "",
    "Identity.Hardware": hardware || "",
    "Identity.MAC": macEntry?.value || "",
    "WAN.ExternalIPAddress": wanIp || "",
    ...(opticalEnabled?{"Optical.RX":opticalRxDbm}:{})
  };
  if (loginEntry) safeFields["Identity.Login"] = String(loginEntry.value).trim();
  if (cpu && cpuStatus === "ready") safeFields["Hardware.CPUPercent"] = cpu.value;
  if (ramUsedPercent != null) {safeFields["Hardware.RAMUsedPercent"]=ramUsedPercent;safeFields["Hardware.RAMReadAt"]=hardwareMetrics.ram.timestamp;}
  if (temperatureC != null) {safeFields["Hardware.TemperatureC"]=temperatureC;safeFields["Hardware.TemperatureReadAt"]=hardwareMetrics.sensors[0].timestamp;}
  for (const item of values) {
    const category = /DNSServer/i.test(item.path) ? "DNS" : /AssociatedDevice/i.test(item.path) ? "WiFi" : /Hosts\.Host|DHCPv4\.Server\.Pool/i.test(item.path) ? "Hosts" : /WANIPConnection|WANPPPConnection|PPP\.Interface|IP\.Interface/i.test(item.path) ? "WAN" : "CPE";
    const scalar = typeof item.value === "string" || typeof item.value === "number" || typeof item.value === "boolean";
    if (scalar) safeFields[`${category}.${item.path}`] = item.value;
  }
  for (const item of dnsValues) safeFields[`DNS.${item.path}`] = item.value;
  const local=localDevices(values,normalizeWifiClients(safeFields),now,interval);
  const wifiChannels=normalizeWifiChannels(safeFields).filter(r=>r.enabled).map(r=>{
    const path=r.radioIndex>100 ? `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${r.radioIndex-100}.Channel` : `Device.WiFi.Radio.${r.radioIndex}.Channel`;
    return {...r,observedAt:sampleTime(values.find(x=>x.path===(r.primary?path:path.replace(/Channel$/,"ChannelsInUse")))?.timestamp,now)};
  });
  const wifiSiteSurvey = normalizeSiteSurvey(safeFields);
  return {
    id: serial || null, genieacsId: String(document._id),
    manufacturer, model, serial,
    firmware, hardware,
    opticalEnabled, opticalAt, mac: macEntry?.value || null, macPath: macEntry?.path || null, tags, opticalRxDbm,
    login: loginEntry ? { type: /WANPPPConnection|PPP\.Interface/i.test(loginEntry.path) ? "pppoe" : "unknown", value: String(loginEntry.value).trim(), path: loginEntry.path } : null,
    wanIp,
    dns: dnsValues.map(item => ({ path: item.path, value: item.value })),
    uptime:uptime.uptimeMetric?.seconds ?? null, uptimeMetric:uptime.uptimeMetric, uptimeAt,
    lastInform: document._lastInform ? new Date(document._lastInform).toISOString() : null,
    ...(collector === true ? { reasons: entries.filter(item => reasonPaths.includes(item.path)) } : {}),
    cpu, cpuStatus, ...hardwareMetrics, fields: safeFields, ...local, lan:lanSettings(values), wifiChannels, wifiSiteSurvey
  };
}

function collectCpeCpuSnapshots() { return withInventoryLock(runCollector) }
async function runCollector() {
  if (!historyAvailable()) return;
  const staleAfterMs = cpuSampleIntervalMs() * 2;
  const cpuSkipped = { missing: 0, invalid: 0, undated: 0, stale: 0 };
  let snapshotCount = 0, sampled = 0, missingSerial = 0, duplicateCount = 0;
  collectorStatus.state = "running";
  collectorStatus.lastStartedAt = new Date().toISOString();
  const result = await runInventoryCycle({
    prepare: async () => {
      const scan = await scanSerials(database, app.log);
      missingSerial = scan.summary.missing;
      duplicateCount = scan.summary.groups;
      return { duplicateSerials: scan.duplicates };
    },
    createCursor: async () => database.collection("devices")
      .find({ $and: [await activeFilter(), { "_deviceId._SerialNumber": { $type: "string", $ne: "" } }] },
        { projection: { ...CPE_DETAIL_PROJECTION, ...trafficProjection } })
      .sort({ _id: 1 }).batchSize(200).maxTimeMS(120000),
    getSerial: document => document._deviceId?._SerialNumber,
    acceptSerial: (serial, seen, context) => eligibleSerial(serial, context.duplicateSerials, seen),
    collect: async (document, serial) => {
      const detail = safeCpeDetails(document, true);
      const lastInformMs = detail.lastInform ? new Date(detail.lastInform).getTime() : NaN;
      const online = Number.isFinite(lastInformMs) && lastInformMs<=Date.now() ? Date.now() - lastInformMs <= CPE_ONLINE_MINUTES * 60000 : null;
      await captureCpeSnapshot({
        sn: serial, genieacsId: detail.genieacsId, manufacturer: detail.manufacturer, model: detail.model,
        firmware: detail.firmware, hardware: detail.hardware, mac: detail.mac, macPath: detail.macPath,
        login: detail.login, wanIp: detail.wanIp, lastInform: detail.lastInform, online, uptime: detail.uptimeMetric,
        reasons: detail.reasons, fields: detail.fields, wifiClients: detail.wifiClients.filter(x=>x.recentlyObserved).map(x=>x.signalRecent ? x : {...x,rssi:null}), neighbors: detail.neighbors.filter(x=>x.recentlyObserved),
        wifiChannels: detail.wifiChannels.filter(x=>x.observedAt && Date.now()-Date.parse(x.observedAt)<=staleAfterMs), wifiSiteSurvey: detail.wifiSiteSurvey
      });
      snapshotCount++;
      await recordTraffic(serial, trafficSamples(document, Date.now(), staleAfterMs), detail.uptimeMetric);
      if (detail.cpuStatus !== "ready") {
        cpuSkipped[detail.cpuStatus]++;
        return;
      }
      if (await recordCpuSample(serial, detail.cpu)) sampled++;
    },
    markMissing: (seen, context) => markCpesMissingFromInventory(seen, context.duplicateSerials),
    cleanup: () => purgeOldHistoryData(),
    log: app.log
  });

  collectorStatus.state = result.complete ? "ok" : "degraded";
  collectorStatus.lastFinishedAt = new Date().toISOString();
  collectorStatus.lastCompleteAt = result.completedAt || collectorStatus.lastCompleteAt;
  collectorStatus.lastFailureCount = result.failureCount;
  collectorStatus.lastFailedCpes = result.failedCpes;
  collectorStatus.lastScanned = result.scanned;
  app.log.info({
    scanned: result.scanned, snapshots: snapshotCount, sampled, cpuSkipped,
    missingSerial, duplicateSerials: duplicateCount, skippedSerial: result.skipped,
    failedCpes: result.failedCpes, failureCount: result.failureCount,
    cursorComplete: result.cursorComplete, missingFromInventory: result.missingMarked,
    intervalMinutes: Math.round(cpuSampleIntervalMs() / 60000), onlineMinutes: CPE_ONLINE_MINUTES
  }, result.complete ? "Coleta de CPEs concluída" : "Coleta de CPEs terminou com falhas");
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
    const [samples, stored, hardwareHistory] = historyAvailable()
      ? await Promise.all([
          getCpuSamples(sn, process.env.APP_MODE === "qa" ? 1440 : 720),
          getCpeCurrentState(sn),
          getCpeHardwareHistory(sn, 24)
        ])
      : [[], null, []];
    const technical = request.analyticsSession.role==="admin" || ["gerencia","redes"].includes(await requestDeviceProfile(request));
    const commercial = technical ? classifier(await readCatalog(postgresClient()))(identity(result.document)) : undefined;
    const fields = sanitizeSnapshotFields(cpe.fields);
    if (!opticalEnabled) {
      delete fields["Optical.RX"];
      delete fields["CPE.VirtualParameters.vSinal_RX"];
    }
    return {
      cpe: { ...stored, ...cpe, fields, commercial, genieacsId: undefined, wifiScore: calculateWifiScore(cpe), id: sn, serial: sn },
      cpuHistory: [...new Map((samples || []).map(s=>[new Date(s.parameterTimestamp||s.collectedAt).getTime(),s])).values()].map(sample => ({
        timestamp: new Date(sample.parameterTimestamp||sample.collectedAt).toISOString(), value: Number(sample.value), path: sample.parameterPath,
        ram: sample.ram, temperature: sample.temperature, rxDbm: opticalEnabled ? sample.rxDbm : null, rssi: sample.rssi,
        parameterTimestamp: sample.parameterTimestamp ? new Date(sample.parameterTimestamp).toISOString() : null
      })),
      hardwareHistory:opticalEnabled?hardwareHistory:hardwareHistory.map(({opticalRxDbm,...rest})=>rest),
      historyAvailable: historyAvailable(), sampleIntervalMinutes: Math.round(cpuSampleIntervalMs() / 60000), retentionDays: cpuSampleRetentionDays(),
      actionsAvailable: await allowRemoteActions(request)
    };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar os dados desta CPE." });
  }
});

registerNbi(app,{ db: () => database, sql: postgresClient, profileFor: requestDeviceProfile, mode: APP_MODE, baseFor });

app.get("/analytics/api/cpes/:id/diff", async (request, reply) => {
  const sn = String(request.params.id || "").trim().slice(0, 160);
  try {
    const result = await findUniqueCpeBySn(sn);
    if (result.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!result.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    const current = safeCpeDetails(result.document);
    return { sn, ...await compareCpeSnapshot(sn, current.fields), retentionDays: cpeDiffRetentionDays(), dnsRetentionDays, generatedAt: new Date().toISOString() };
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
    const [changes, snapshots, comparison, dnsChanges] = await Promise.all([
      getCpeChanges(sn), getCpeSnapshots(sn, 1), compareCpeSnapshot(sn, current.fields), getCpeChanges(sn, 501, true)
    ]);
    return {
      sn, fields: sanitizeSnapshotFields(current.fields), changes,
      dnsChanges: dnsChanges.slice(0, 500), dnsTruncated: dnsChanges.length > 500,
      currentDiff: comparison.changes,
      latestSnapshotAt: snapshots[0]?.capturedAt || null,
      retentionDays: cpeDiffRetentionDays(), dnsRetentionDays, generatedAt: new Date().toISOString()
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
    const status = ageMinutes == null ? "unknown" : ageMinutes <= staleAfterMinutes ? "recent" : "stale";
    if (request.query.view === "n1") {
      const rx = cpe.opticalRxDbm;
      return {
        status, lastInform:cpe.lastInform, login:cpe.login?.value || null,
        neighborCount:cpe.neighborCount, activeHosts:cpe.activeHosts, wiredHosts:cpe.wiredHosts,
        wifiClientCount:cpe.wifiClientCount, wifiAlert:status==="recent" ? wifiAlert(cpe) : null,
        opticalEnabled, opticalStatus:rx==null ? null : rx<=-27 ? "critical" : rx<=-25 ? "attention" : "normal"
      };
    }
    return {
      sn, status,
      lastInform: cpe.lastInform, ageMinutes, staleAfterMinutes, cpu: cpe.cpu, cpuStatus:cpe.cpuStatus, opticalEnabled, opticalAt:cpe.opticalAt, opticalRxDbm: cpe.opticalRxDbm,
      ram:cpe.ram, sensors:cpe.sensors, ramUsedPercent:cpe.ramUsedPercent, temperatureC:cpe.temperatureC, uptimeAt:cpe.uptimeAt,
      wifiChannels:cpe.wifiChannels, activeHosts:cpe.activeHosts,wiredHosts:cpe.wiredHosts,
      uptime: cpe.uptime, login: cpe.login?.value || null, wanIp: cpe.wanIp,
      dnsServers: cpe.dns.map(item => item.value), wifiClientCount: cpe.wifiClientCount,
      neighborCount: cpe.neighborCount, generatedAt: new Date().toISOString()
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
    const days = Number.parseInt(String(request.query?.days || "30"), 10) || 30;
    return { sn, ...await getCpeTimeline(sn, days), generatedAt: new Date().toISOString() };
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
    return { sn, uptimeReported: Boolean(cpe.uptimeMetric), ...await getCpeReboots(sn, 30), generatedAt: new Date().toISOString() };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível carregar o histórico de reinicializações." });
  }
});

app.get("/analytics/api/cpes/:id/traffic", async (request, reply) => {
  const sn = String(request.params.id || "").trim();
  const hours = Number(request.query.hours ?? 24);
  const maxHours = process.env.APP_MODE === "qa" ? 1440 : 720;
  if (!sn || sn.length > 160 || !Number.isInteger(hours) || hours < 1 || hours > maxHours)
    return reply.code(400).send({ error: `Informe um SN válido e um intervalo de 1 a ${maxHours} horas.` });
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

registerClientsRoute(app, { current:async sn=>{
  const result=await findUniqueCpeBySn(sn);
  return result.document ? safeCpeDetails(result.document) : null;
}, requireUniqueSerial, getCpeNeighbors, getCpeWifiClients, getCpeWifiChannelHistory, cpuSampleIntervalMs });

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
    const [channels, survey, device] = await Promise.all([getCpeWifiChannelHistory(sn), getCpeWifiSiteSurvey(sn),findUniqueCpeBySn(sn)]);
    const currentChannels=device.document ? safeCpeDetails(device.document).wifiChannels : [];
    return { sn, channels, currentChannels, survey: survey.slice(0, 15000).map(row=>({...row,centerChannel:centerChannel(row.channel,row.bandwidth)})), surveyTruncated: survey.length > 15000,
      recommendations: recommendWifiChannels(channels, survey),
      generatedAt: new Date().toISOString(), surveyDays: 7 };
  } catch (error) { request.log.error(error); return reply.code(503).send({ error: "Erro ao carregar análise de rádio." }); }
});


registerAddressImports(app, {
  adminOnly, database: () => database, sql: postgresClient, getLocations: getCpeLocations,
  paths: ['VirtualParameters.vLoginPPPoE', ...[...CPE_SAFE_PARAMETER_PATHS].filter(path => /(?:WANPPPConnection|PPP\.Interface)\.\d+\.Username$/.test(path))]
})

app.get("/analytics/api/cpes/map/points", { preHandler: mapReadAccess }, async (request, reply) => {
  try {
    if (!historyAvailable()) return reply.code(503).send({ error: "Banco de histórico não configurado." });
    const locations = await getCpeLocations();
    const locationBySn = new Map((locations || []).map(location => [location.sn, location]));
    const devices = await database.collection("devices").aggregate([
      { $match: await activeFilter() },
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
        latitude: location?.latitude ?? null, longitude: location?.longitude ?? null,
        locationSource: location?.source ?? null, estimated: location?.estimated ?? false,
        cep: location?.cep || "", street: location?.street || "", complement: location?.complement || "",
        neighborhood: location?.neighborhood || "", city: location?.city || "", state: location?.state || ""
      };
    });
    return { addressImport: true, points: cpes.filter(cpe => cpe.latitude !== null && cpe.longitude !== null), cpes, generatedAt: new Date().toISOString() };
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
  const coord = value => value == null || (typeof value === "string" && !value.trim()) ? null :
    typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  const latitude = coord(body.latitude), longitude = coord(body.longitude);
  if (!sn || !/^\d{8}$/.test(cep) || (state && !/^[A-Z]{2}$/.test(state)) ||
      ((latitude !== null || longitude !== null) && (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180))) {
    return reply.code(400).send({ error: "Confira CPE, CEP e UF. Informe ambas as coordenadas válidas ou deixe as duas vazias." });
  }
  if (!historyAvailable()) return reply.code(503).send({ error: "Banco de histórico não configurado." });
  try {
    const match = await findUniqueCpeBySn(sn);
    if (match.duplicate) return reply.code(409).send({ error: "SN duplicado no inventário." });
    if (!match.document) return reply.code(404).send({ error: "CPE não encontrada por SN." });
    await withInventoryLock(async()=>{
    if((await postgresClient()`SELECT sn FROM cpe_archives WHERE sn=${sn}`).length)throw Error('CPE arquivada')
    await saveCpeLocation(sn, {
      cep,
      street: String(body.street || "").slice(0, 160),
      complement: String(body.complement || "").slice(0, 120),
      neighborhood: String(body.neighborhood || "").slice(0, 120),
      city: String(body.city || "").slice(0, 120),
      state, latitude, longitude
    }, request.analyticsSession.username);
    })
    return { saved: true, sn };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível salvar a localização da CPE." });
  }
});

const CPE_LIST_COLUMNS = ["brand","commercialModel","platform","groups","labels","life","approval","online", "rxDbm", "wifiScore", "name", "manufacturer", "model", "firmware", "hardware", "mac", "login", "wanIp", "lastInform", "tags", "locality"];
const DEFAULT_CPE_LIST_COLUMNS = ["online", "login", "name", "manufacturer", "model", "tags", "locality", "firmware", "rxDbm", "wifiScore", "lastInform"];

const cpeTabs=["overview","operations","telemetry","wifi-analysis","local-network","neighbors","diagnostic","history","configuration","logins","ids"];
const tabsKey = session=>session.authSource==="genieacs" ? "genieacsTabs" : "tabs";
app.put("/analytics/api/profile/cpe-tabs",async(req,reply)=>{
  const order=req.body?.order;
  if (!Array.isArray(order) || order.length>cpeTabs.length || new Set(order).size!==order.length ||
      order.some(id=>!cpeTabs.includes(id))) return reply.code(400).send({error:"Ordem de abas inválida."});
  await saveCpeListProfile(req.analyticsSession.username,{[tabsKey(req.analyticsSession)]:order});
  return {saved:true};
});

app.get("/analytics/api/profile/cpe-list", async (request, reply) => {
  try {
    const preferences = await getCpeListProfile(request.analyticsSession.username);
    const columns = preferences?.columns
      ? preferences.version === 2 ? preferences.columns : [...new Set([...preferences.columns, "login", "wanIp"])]
      : DEFAULT_CPE_LIST_COLUMNS;
    return { columns, opticalEnabled, tabs:preferences?.[tabsKey(request.analyticsSession)] || [] };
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

app.get("/analytics/api/inventory/device-facets", { preHandler: technicalProfileOnly }, async (request, reply) => {
  try {
    const facets = await database.collection("devices").aggregate([
      { $match: await activeFilter() },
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

app.get("/analytics/api/atendimento/cpes", { preHandler: attendanceSearchOnly }, async (request, reply) => {
  const login = String(request.query.login || "").trim().slice(0, 160);
  if (!login) return { items: [], total: 0, moreResults: false };
  const escapedLogin = login.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const loginFields = [
    "VirtualParameters.vLoginPPPoE._value",
    "Device.PPP.Interface.1.Username._value",
    "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username._value"
  ];
  try {
    const documents = await database.collection("devices").aggregate([
      { $match: await activeFilter() },
      { $match: { $or: loginFields.map(field => ({ [field]: { $regex: `^${escapedLogin}$`, $options: "i" } })) } },
      { $project: inventoryListConfig.devices.projection },
      { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
      { $match: { _id: { $type: "string", $ne: "" }, count: 1 } },
      { $replaceRoot: { newRoot: "$device" } },
      { $sort: { _lastInform: -1, "_deviceId._SerialNumber": 1 } },
      { $limit: 11 }
    ], { maxTimeMS: 15000 }).toArray();
    const limited = documents.length > 10;
    const rows = documents.slice(0, 10).map(document => {
      const item = inventoryListRow("devices", document);
      return { id: item.id, serial: item.serial, manufacturer: item.manufacturer, model: item.model,
        firmware: item.firmware, login: item.login, lastInform: item.lastInform };
    });
    return { items: rows, total: rows.length, moreResults: limited };
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Não foi possível consultar esse login no inventário." });
  }
});

app.get("/analytics/api/virtual-parameters/:id",{preHandler:technicalProfileOnly},async(req,reply)=>{
  const session=req.analyticsSession;
  if (session.role!=="admin" && await requestDeviceProfile(req)!=="redes")
    return reply.code(403).send({error:"O código está disponível apenas para Administração e Redes."});
  const id=req.params.id;
  if (!id || id.length>256) return reply.code(400).send({error:"Identificador inválido."});
  const doc=await database.collection("virtualParameters").findOne({_id:id},{projection:{_id:1,script:1},maxTimeMS:5000});
  if (!doc) return reply.code(404).send({error:"Parâmetro não encontrado."});
  reply.header("Cache-Control","no-store");
  const script=typeof doc.script==="string"?doc.script:"";
  const sensitive=/password|passwd|senha|credential|secret|token|authorization|api[_-]?key|private.key|passphrase|pre.?shared|https?:\/\/[^/\s]+@/i;
  return {id,script:script.slice(0,128000).split(/\r?\n/).map(line=>sensitive.test(line)?"// Linha sensível ocultada":line).join("\n"),
    truncated:script.length>128000};
});

app.get("/analytics/api/inventory/:kind", { preHandler: technicalProfileOnly }, async (request, reply) => {
  const kind = String(request.params.kind || "");
  if (["tasks","faults"].includes(kind)) return reply.code(403).send({ error: "Lista restrita." });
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
  let options;
  if (kind==="devices" && request.query.dimension) {
    const {dimension,selection}=request.query;
    if (!dimensions.includes(dimension)) return reply.code(400).send({error:"Agrupamento inválido."});
    const categories=buckets(await classifiedFleet(),dimension);
    options=categories.map(([name,rows])=>({name,count:rows.length}));
    if (selection) filters.push({_id:{$in:(categories.find(([key])=>key===selection)?.[1] || []).map(x=>x.deviceId)}});
  }
  const filter = filters.length > 1 ? { $and: filters } : filters[0] || {};

  try {
    const collection = database.collection(config.collection);
    if (kind === "devices") {
      const [{ documents, countRows }] = await collection.aggregate(
        [{$match:await activeFilter()},...devicePagePipeline(config.projection, filter, page, limit)], { maxTimeMS: 30000 }
      ).toArray();
      const total = countRows[0]?.total || 0;
      const metrics = await inventoryMetrics(collection, documents, INVENTORY_RADIOS, safeCpeDetails, CPE_ONLINE_MINUTES);
      const classify=classifier(await readCatalog(postgresClient()));
      const items = documents.map((document, index) => ({ ...inventoryListRow(kind, document), ...classify(identity(document)), ...metrics[index] }));
      const locations = historyAvailable() && (await mapPermissions(request.analyticsSession)).canRead ? await getCpeLocationsForSerials(items.map(item => item.serial)) : [];
      const locationBySn = new Map(locations.map(location => [location.sn, location]));
      const enrichedItems = items.map(item => {
        const location = locationBySn.get(item.serial);
        const locality = location ? [location.neighborhood, location.city, location.state].filter(Boolean).join(" · ") : "";
        return { ...item, locality, location: location || null };
      });
      return { kind, page, limit, total, pages: Math.ceil(total / limit), search, generatedAt: new Date().toISOString(), options, items: enrichedItems };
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
      .aggregate([{$match:await activeFilter()},...pipeline], { maxTimeMS: 30000 })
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
      { $match: await activeFilter() },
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
      { $match: await activeFilter() },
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
      quality: result[0] || {}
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
  await client.connect();
  database = client.db(OPERATIONAL_DATABASE);
  await initHistoryStore();
  await migrateNbi(postgresClient());
  await migrateCatalog(postgresClient());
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
  if (APP_MODE === "qa" && process.env.ANALYTICS_QA_ADMIN_PASSWORD) {
    const qaAdminPassword = String(process.env.ANALYTICS_QA_ADMIN_PASSWORD).slice(0, 256);
    const updated = await updateAppUserPassword("admin", passwordFields(qaAdminPassword));
    if (!updated) throw new Error("ANALYTICS_QA_ADMIN_PASSWORD definido, mas o usuário admin não existe no banco local");
    await ensureQaAdminProfile();
    app.log.info("Senha de QA aplicada ao admin somente em modo qa");
  }
  if (APP_MODE === "qa") {
    const attendancePassword = String(process.env.ANALYTICS_QA_ATTENDANCE_PASSWORD || "user").slice(0, 256);
    await ensureQaAttendanceUser(passwordFields(attendancePassword));
    app.log.info("Conta user de QA disponível no perfil Atendimento");
  }
  if (legacyControlClient) await legacyControlClient.close();
  if (legacyControlUri) app.log.info("Migração de dados administrativos MongoDB → PostgreSQL concluída/verificada");
  configureOptics((await applicationSettings()).opticalEnabled);
  const collectOnce = process.argv.includes("--collect-once");
  if (collectOnce) {
    if (!historyAvailable()) throw new Error("Coleta requer histórico configurado");
  } else if (historyAvailable()) {
    // A deployment must not trigger an extra full scan outside the normal cadence.
    const interval = cpuSampleIntervalMs();
    const [{last}] = await postgresClient()`SELECT max(captured_at) AS last FROM cpe_snapshots`;
    const now = Date.now();
    const previous = last ? new Date(last).getTime() : null;
    const delay = APP_MODE==="qa" ? 10000 :
      previous && previous<=now ? interval - ((now-previous)%interval) : interval;
    collectorStatus.nextScheduledAt = new Date(now+delay).toISOString();
    let cpuSampleTimer;
    const tick = () => {
      collectorStatus.nextScheduledAt = new Date(Date.now()+interval).toISOString();
      cpuSampleTimer=setTimeout(tick,interval);
      cpuSampleTimer.unref();
      collectCpeCpuSnapshots().catch(error => app.log.error({ err:error }, "Falha na coleta CPU CPE"));
    };
    cpuSampleTimer=setTimeout(tick,delay);
    cpuSampleTimer.unref();
    app.addHook("onClose", async () => { clearTimeout(cpuSampleTimer); await closeHistoryStore(); });
    app.log.info({ intervalMinutes: Math.round(cpuSampleIntervalMs() / 60000), retentionDays: cpuSampleRetentionDays() }, "Histórico de CPU das CPEs habilitado");
  } else {
    app.log.warn("Histórico de CPU desabilitado: configure ANALYTICS_HISTORY_URL");
  }
  const selected = await activeMongoConnection();
  if (selected) {
    try {
      const selectedUri = decryptValue(selected.uri_encrypted);
      validateConnectionUri(selectedUri);
      const selectedClient = new MongoClient(selectedUri, { serverSelectionTimeoutMS: 5000, appName: "genieacs-analytics" });
      await selectedClient.connect();
      await selectedClient.db(selected.database_name).command({ ping: 1 });
      activeOperationalClient = selectedClient;
      activeUri=selectedUri;
      database = selectedClient.db(selected.database_name);
      primarySource = selectedUri === URI && selected.database_name === OPERATIONAL_DATABASE;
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
    if (APP_MODE === "production" && process.env.GENIEACS_NBI_URL) {
      let checking = false;
      const timer = setInterval(async () => {
        if (checking || !baseFor()) return;
        checking = true;
        const source = database;
        try { await checkPending(postgresClient(), rows => readPending(source,rows)); }
        catch { app.log.warn("Verificação de operações NBI indisponível"); }
        finally { checking = false; }
      }, 120000);
      timer.unref();
      app.addHook("onClose",async () => clearInterval(timer));
    }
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
