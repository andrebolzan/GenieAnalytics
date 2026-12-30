import test from "node:test";
import assert from "node:assert/strict";
import { canSendTask, submitTask, taskFor } from "../src/action-policy.mjs";

test("NBI exige PRD e admin ou Redes, inclusive se QA receber URL por engano", () => {
  for (const [role, profile, expected] of [
    ["admin", "gerencia", true], ["viewer", "redes", true],
    ["viewer", "gerencia", false], ["viewer", "atendimento", false],
    ["viewer", undefined, false], [undefined, "redes", false]
  ]) {
    assert.equal(canSendTask("production", "configured", role, profile), expected);
    assert.equal(canSendTask("production", "", role, profile), false);
    assert.equal(canSendTask("qa", "configured", role, profile), false);
  }
});

test("atualização e reboot fazem um único POST com margem para a sessão CWMP", async t => {
  assert.equal(taskFor("reset"), null);
  for (const [action, expected, code, status] of [
    ["summon", { name: "refreshObject", objectName: "" }, 200, "completed"],
    ["reboot", { name: "reboot" }, 202, "queued"]
  ]) {
    const timeout = t.mock.method(AbortSignal, "timeout");
    const send = t.mock.fn(async () => Response.json({ _id: "0123456789abcdef01234567" }, { status: code }));
    const outcome = await submitTask("http://nbi.invalid", "serial%2D/a", taskFor(action), send);
    assert.deepEqual(outcome, { httpStatus: code, status, accepted: true, taskId: "0123456789abcdef01234567" });
    assert.equal(send.mock.callCount(), 1);
    const [url, options] = send.mock.calls[0].arguments;
    assert.equal(url.pathname, "/devices/serial%252D%2Fa/tasks");
    assert.ok(url.searchParams.has("connection_request"));
    assert.equal(url.searchParams.get("timeout"), "10000");
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), expected);
    assert.equal(options.redirect, "error");
    assert.equal(timeout.mock.calls[0].arguments[0], 180000);
    assert.equal(options.signal, timeout.mock.calls[0].result);
    timeout.mock.restore();
  }
});

test("falha explícita é diferente de fila e de resposta incerta, sem reenvio", async t => {
  for (const [reply, status, accepted, taskId = null] of [
    [new Response("No such device", { status: 404 }), "failed", false],
    [Response.json({ _id: "0123456789abcdef01234567" }, { status: 202, statusText: "Task faulted" }), "failed", true, "0123456789abcdef01234567"],
    [new DOMException("timeout", "TimeoutError"), "unknown", null],
    [new TypeError("connection reset"), "unknown", null],
    [new Response("gateway", { status: 504 }), "unknown", null],
    [new Response(null, { status: 408 }), "unknown", null],
    [new Response(null, { status: 500 }), "unknown", null],
    [new Response(null, { status: 204 }), "unknown", null],
    [new Response("{"), "unknown", null],
    [Response.json({}, { status: 202 }), "unknown", null]
  ]) {
    const send = t.mock.fn(async () => {
      if (reply instanceof Error) throw reply;
      return reply;
    });
    const result = await submitTask("http://nbi.invalid", "demo", taskFor("reboot"), send);
    assert.equal(result.status, status);
    assert.equal(result.accepted, accepted);
    assert.equal(result.taskId, taskId);
    assert.equal(send.mock.callCount(), 1);
  }
});

import { MongoClient, ObjectId } from "mongodb";
import { listNbi, revalidate, safeParameters } from "../src/nbi-inventory.mjs";
import { manageTask } from "../src/action-policy.mjs";
import { validSelection } from "../src/nbi-routes.mjs";

test("NBI usa apenas os caminhos oficiais e não segue redirecionamentos", async t => {
  const id = "a".repeat(24);
  for (const [command, target, method, path, status] of [
    ["cancel", id, "DELETE", "/tasks/"+id, "cancelled"],
    ["retry", id, "POST", "/tasks/"+id+"/retry", "queued"],
    ["clear", "abc%2D:default", "DELETE", "/faults/abc%252D%3Adefault", "completed"]
  ]) {
    const send = t.mock.fn(async () => new Response(null,{status:200}));
    assert.equal((await manageTask("http://nbi.invalid",command,target,send)).status,status);
    const [url,options] = send.mock.calls[0].arguments;
    assert.equal(url.pathname,path);
    assert.equal(options.method,method);
    assert.equal(options.redirect,"error");
    assert.equal(send.mock.callCount(),1);
  }
  const selection = { id, operationId: "c".repeat(32), revision: "b".repeat(64), confirm: "cancel" };
  for (const change of [{id:"*"}, {id:[id]}, {id:""}, {confirm:true}, {confirm:"retry"}, {revision:""}]) {
    assert.equal(validSelection("tasks","cancel",{...selection,...change}), false);
  }
  assert.equal(validSelection("tasks","cancel",selection),true);
});

test("parâmetros expõem somente caminhos e valores permitidos", () => {
  const params = safeParameters({parameterValues:[
    ["Device.WiFi.Radio.1.Channel",11],["Device.WiFi.Password","abc"],
    ["Device.PPP.Token","token123"],["Device.WiFi.Radio.1.Enable","private"],
    ["Device.Unknown","secret"],["https://user:pass@invalid"]
  ]});
  assert.equal(params[0],"Device.WiFi.Radio.1.Channel = 11");
  assert.doesNotMatch(JSON.stringify(params),/private|secret|abc|token|pass|invalid/i);
});

// $documents supplies synthetic rows without inserting into the read-only QA database.
test("Mongo QA resolve identidade, filtros, paginação e revisão da seleção", {skip:process.env.APP_MODE!=="qa"}, async () => {
  const client = new MongoClient(process.env.MONGODB_URI);
  try {
    const db = client.db("genieacs_qa");
    const device = "020000-Router-cpe-demo-001";
    const docs = [1,2].map(n=>({_id:new ObjectId(),name:"reboot",device,timestamp:new Date(1000*n)}));
    const source = {collection: kind=>kind==="devices" ? db.collection(kind) : {
      aggregate: stages=>db.aggregate([{ $documents: docs },...stages])
    }};
    const sql=Object.assign(async()=>[],{json:JSON.stringify});
    const list = await listNbi(source,sql,"tasks",{sn:"cpe-demo-001",search:"reiniciar",limit:1,page:2},true);
    assert.equal(list.total,2);
    const [entry] = list.items;
    assert.equal(entry.id,String(docs[0]._id));
    assert.equal(entry.manufacturer,"QA");
    assert.equal(entry.origin,"Externa");
    assert.equal(entry.username,null);
    assert.equal((await revalidate(source,sql,"cancel",entry)).sn,"cpe-demo-001");
    docs[0].name = "factoryReset";
    assert.equal(await revalidate(source,sql,"cancel",entry),null);
    const fault = { _id:device+":task_"+docs[0]._id,code:"cwmp.9005",timestamp:new Date(), message:"abcSecret" };
    docs.splice(0,2,fault);
    const failures = await listNbi(source,sql,"faults",{sn:"cpe-demo-001",search:"Router"},true);
    assert.equal(failures.items[0].action,"clear");
    assert.doesNotMatch(JSON.stringify(failures),/abcSecret/);
  } finally { await client.close(); }
});
