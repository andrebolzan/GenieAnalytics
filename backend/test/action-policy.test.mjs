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
    const send = t.mock.fn(async () => Response.json({ _id: "abc" }, { status: code }));
    const outcome = await submitTask("http://nbi.invalid", "serial%2D/a", taskFor(action), send);
    assert.deepEqual(outcome, { status, accepted: true, taskId: "abc" });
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
    [Response.json({ _id: "abc" }, { status: 202, statusText: "Task faulted" }), "failed", true, "abc"],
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
