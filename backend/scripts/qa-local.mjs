import assert from "node:assert/strict";
import { networkInterfaces } from "node:os";
import postgres from "postgres";
import { resolve } from "node:path";
import { browse } from "./qa-browser.mjs";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { once } from "node:events";
import { MongoClient } from "mongodb";
import { devices, verify } from "./qa-flow.mjs";

const host = "127.0.0.1";
assert.deepEqual(Object.keys(networkInterfaces()), ["lo"], "QA exige rede isolada");
assert(networkInterfaces().lo.some(addr => addr.address === host));
const username = "admin";
const password = username; // Par sintético exclusivo do namespace DEV.
const dir = mkdtempSync(".qa-");
process.env.HOME = resolve(dir);
process.env.TMPDIR = resolve(dir);
const env = { PATH: process.env.PATH, LANG: "C", HOME: process.cwd() + "/" + dir };
const children = [];
const secret = () => randomBytes(32).toString("hex");
const controller = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => controller.abort());
}

async function start(name, args, ready, settings = {}, requestedPort = 0) {
  controller.signal.throwIfAborted();
  const socket = createServer().listen(requestedPort, host);
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  const child = spawn(name, args(port), {
    env: { ...env, ...settings, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"]
  });
  const closed = new Promise(resolve => child.once("close", resolve));
  children.push({ child, closed });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error(name + " sem prontidão")), 120000);
    const failed = () => reject(Error(name + " interrompido antes de ficar pronto"));
    controller.signal.addEventListener("abort", failed, { once: true });
    child.once("error", failed);
    closed.then(() => { clearTimeout(timeout); failed(); });
    let buffer = "";
    function read(chunk) {
      buffer = (buffer + chunk).slice(-8192);
      if (buffer.includes(ready)) {
        clearTimeout(timeout);
        resolve();
      }
    }
    child.stdout.on("data", read);
    child.stderr.on("data", read);
  });
  console.log(name, "pronto em", port);
  return { port, child, closed };
}

async function stop({child, closed}) {
  if (child.exitCode === null && !child.signalCode) child.kill(child.spawnfile === "postgres" ? "SIGINT" : "SIGTERM");
  const timeout = setTimeout(() => child.kill("SIGKILL"), 10000);
  await closed;
  clearTimeout(timeout);
}

let scenario;
async function check(name, run) {
  scenario = name;
  const result = await run();
  console.log("OK", name);
  return result;
}

async function outage(api, db) {
  assert.equal(db.child.exitCode, null);
  await stop(db);
  const response = await fetch(`http://${host}:${api.port}/analytics/api/health`, {
    redirect: "error", signal: AbortSignal.timeout(35000)
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).status, "error");
}

try {
  scenario = "inicialização PostgreSQL";
  const pg = dir + "/pg";
  const mongo = dir + "/mongo";
  mkdirSync(mongo);
  execFileSync("initdb", ["-D", pg, "-U", "qa", "-A", "trust", "-E", "UTF8"], { env, timeout: 45000, stdio: "ignore" });
  const runPostgres = requestedPort => start("postgres", port =>
    ["-D", pg, "-h", host, "-p", String(port), "-k", env.HOME], "ready to accept connections", {}, requestedPort);
  const pgServer = await runPostgres();
  execFileSync("createdb", ["-h", host, "-p", String(pgServer.port), "-U", "qa", "qa_dev"], { env, timeout: 45000, stdio: "ignore" });
  scenario = "inicialização MongoDB";
  const runMongo = requestedPort => start("mongod", port =>
    ["--dbpath", mongo, "--bind_ip", host, "--port", String(port), "--nounixsocket"],
    "Waiting for connections", {}, requestedPort);
  const mongoServer = await runMongo();
  const uri = `mongodb://${host}:${mongoServer.port}/qa_dev?directConnection=true`;
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.db().collection("devices").insertMany(devices());
  } finally {
    await client.close();
  }
  const settings = {
    APP_MODE: "development", QA_LOOPBACK: "1", SERVE_FRONTEND: "true",
    FRONTEND_DIST: resolve("../frontend/dist"), TLS_ENABLED: "false", COOKIE_SECURE: "false",
    MONGODB_DATABASE: "qa_dev", MONGODB_URI: uri,
    ANALYTICS_HISTORY_URL: `postgres://qa@${host}:${pgServer.port}/qa_dev`,
    ANALYTICS_CONFIG_KEY: secret()
  };
  const runApi = bootstrap => start(process.execPath, () => ["src/server.mjs"],
    "Snapshot somente leitura das CPEs concluído", { ...settings, ...bootstrap });
  const connect = () => postgres(settings.ANALYTICS_HISTORY_URL, { connect_timeout: 5 });
  let sql = connect();
  async function state() {
    const rows = await sql`SELECT sn, observed_at::text FROM cpe_current_state WHERE online=false ORDER BY sn`;
    assert.equal(rows.length, 20);
    const events = await sql`SELECT sn FROM cpe_lifecycle_events WHERE event_type='abandoned'`;
    assert.deepEqual(events.map(row => row.sn), ["cpe-demo-100"]);
    const users = await sql`SELECT created_at::text, password_changed_at::text FROM app_users
      WHERE username='admin' AND role='admin' AND active AND NOT must_change_password`;
    assert.equal(users.length, 1);
    return JSON.stringify([rows, users]);
  }
  try {
    await check("banco vazio rejeita senha inicial curta mesmo com override DEV", async () => {
      const result = spawnSync(process.execPath, ["src/server.mjs"], {
        env: { ...env, ...settings, PORT: "0", ANALYTICS_INITIAL_ADMIN_PASSWORD: password,
          ANALYTICS_DEV_ADMIN_PASSWORD: password },
        encoding: "utf8", timeout: 45000, killSignal: "SIGKILL"
      });
      assert.equal(result.status, 1);
      assert((result.stdout + result.stderr).includes("Defina ANALYTICS_INITIAL_ADMIN_PASSWORD"));
      assert.equal((await sql`SELECT username FROM app_users`).length, 0);
    });
    const initial = secret();
    const fresh = await check("bootstrap e primeira coleta", () => runApi({
      ANALYTICS_INITIAL_ADMIN_PASSWORD: initial
    }));
    await check("senha inicial e troca obrigatória", async () => {
      const response = await fetch(`http://${host}:${fresh.port}/analytics/api/auth/login`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(35000),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password: initial })
      });
      assert.equal(response.status, 200);
      const cookie = response.headers.get("set-cookie")?.split(";")[0];
      assert(cookie);
      const blocked = await fetch(`http://${host}:${fresh.port}/analytics/api/overview`, {
        headers: { cookie }, redirect: "error", signal: AbortSignal.timeout(35000)
      });
      assert.equal(blocked.status, 403);
      assert.equal((await blocked.json()).mustChangePassword, true);
      const login = await response.json();
      assert(login.authenticated === true && login.mustChangePassword === true);
    });
    await stop(fresh);
    const api = await check("ativação DEV", () => runApi({
      ANALYTICS_DEV_ADMIN_PASSWORD: password
    }));
    const before = await check("PostgreSQL e evento abandoned", state);
    await check("HTTP inicial", () => verify(api.port, password));
    await check("Chromium inicial", () => browse(api.port, password));
    await check("MongoDB parado → 503", () => outage(api, mongoServer));
    await stop(api);
    // O cadastro persistido contém a URI original.
    await check("retomada MongoDB", () => runMongo(mongoServer.port));
    const restarted = await check("reinício sem bootstrap e nova coleta", () => runApi({}));
    await check("observed_at e administrador preservados", async () => assert.equal(await state(), before));
    await check("HTTP após reinício", () => verify(restarted.port, password));
    await check("Chromium após reinício", () => browse(restarted.port, password));
    await sql.end({timeout: 2});
    sql = null;
    await check("PostgreSQL parado → 503", () => outage(restarted, pgServer));
    await stop(restarted);
    await check("retomada PostgreSQL", () => runPostgres(pgServer.port));
    sql = connect();
    const recovered = await check("API após retomada PostgreSQL", () => runApi({}));
    await check("persistência após reinício PostgreSQL", async () => assert.equal(await state(), before));
    await check("HTTP após retomada PostgreSQL", () => verify(recovered.port, password));
  } finally {
    await sql?.end({timeout: 2});
  }
  controller.signal.throwIfAborted();
  console.log("Cenários DEV concluídos. Instalação Debian e homologação pendentes.");
} catch (error) {
  console.error("FALHA", scenario, error.name);
  process.exitCode = 1;
} finally {
  for (const server of children.reverse()) await stop(server);
  rmSync(dir, { recursive: true, force: true });
}
