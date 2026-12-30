import { canSendTask, manageTask, submitTask, taskFor } from "./action-policy.mjs";
import { recordOperation, operationHistory } from "./nbi-audit.mjs";
import { labels, listNbi, revalidate } from "./nbi-inventory.mjs";

export function nbiBase(url) {
  try {
    const base = new URL(url);
    if (["http:","https:"].includes(base.protocol) && !base.username && !base.password) return base;
  } catch {}
  return null;
}

export function validSelection(kind, action, body) {
  if (!body || body.confirm !== action || !/^[a-f0-9]{32}$/.test(body.operationId) ||
      typeof body.operationId !== "string" || typeof body.id !== "string" ||
      typeof body.revision !== "string" || !/^[a-f0-9]{64}$/.test(body.revision)) return false;
  if (kind === "tasks") return ["cancel","retry"].includes(action) && /^[a-f0-9]{24}$/.test(body.id);
  return kind === "faults" && action === "clear" && body.id.length <= 512 && /^[^:/\s*]+:[^/\s*]+$/.test(body.id);
}

export function registerNbi(app, { db, sql, profileFor, mode, baseFor, send }) {
  const reject = (reply, code, error) => reply.code(code).send({ status: "failed", accepted: false, taskId: null, error });
  async function authorize(request,reply) {
    const { username, role, authSource } = request.analyticsSession;
    const profile = await profileFor(request);
    if (role !== "admin" && !(role === "viewer" && profile === "redes")) {
      return reject(reply,403,"Acesso restrito a administradores e Redes.");
    }
    const base = baseFor();
    request.operator = { username, role, profile, authSource };
    request.nbiBase = canSendTask(mode,base,role,profile) ? base : null;
    if (request.method === "POST" && !request.nbiBase) return reject(reply,403,"Ação remota bloqueada neste ambiente ou conexão.");
  }

  async function dispatch(request, reply, operation, sendOnce) {
    let result;
    try {
      result = await recordOperation(sql(), { ...operation, ...request.operator, id: request.body.operationId }, sendOnce);
    } catch {
      return reject(reply,503,"Auditoria indisponível. Comando não enviado.");
    }
    const codes = { completed: 200, cancelled: 200, queued: 202, failed: 502, unknown: 504 };
    return reply.code(result.duplicate ? 409 : codes[result.status]).send({ action: operation.command, ...result });
  }

  for (const kind of ["tasks","faults"]) {
    app.get("/analytics/api/inventory/" + kind, { preHandler: authorize }, async (request,reply) => {
      try {
        return await listNbi(db(),sql(),kind,request.query,Boolean(request.nbiBase));
      } catch {
        return reply.code(503).send({ error: "Consulta de tarefas e falhas indisponível." });
      }
    });
    app.post("/analytics/api/inventory/" + kind + "/actions/:action", { preHandler: authorize }, async (request,reply) => {
      const command = request.params.action;
      if (!validSelection(kind,command,request.body)) return reject(reply,400,"Seleção ou confirmação inválida.");
      const source = db();
      let item;
      try { item = await revalidate(source,sql(),command,request.body); }
      catch { return reject(reply,503,"Não foi possível conferir a seleção. Comando não enviado."); }
      if (!item || source !== db()) return reject(reply,409,"Registro alterado, expirado ou indisponível. Atualize a lista.");
      const { sn, deviceId, taskId, faultId, faultCode, id, type } = item;
      return dispatch(request,reply,{ command, sn, deviceId, taskId, faultId, faultCode, taskType: type },
        () => manageTask(request.nbiBase,command,id,send));
    });
  }

  app.get("/analytics/api/cpes/:id/operations", { preHandler: authorize }, async (request, reply) => {
    const sn = request.params.id.trim();
    if (!sn || sn.length > 160) return reject(reply,400,"Serial inválido.");
    const page = Math.min(10000,Math.max(1,parseInt(request.query.page) || 1));
    const history = await operationHistory(sql(),sn,page,request.query.pending === "1");
    return { ...history, labels };
  });

  app.post("/analytics/api/cpes/:id/actions/:action", { preHandler: authorize }, async (request,reply) => {
    const sn = request.params.id.trim();
    const command = request.params.action;
    const task = taskFor(command);
    if (!sn || sn.length > 160 || !task) return reject(reply,400,"Ação ou serial inválido.");
    if (request.body?.confirm !== command || typeof request.body.operationId !== "string" ||
        !/^[a-f0-9]{32}$/.test(request.body.operationId)) return reject(reply,400,"Confirme a ação e identifique a operação.");
    const source = db();
    let devices;
    try {
      devices = await source.collection("devices").find({ "_deviceId._SerialNumber": sn },
        { projection: { _id: 1 }, maxTimeMS: 5000 }).limit(2).toArray();
      if ((await sql()`SELECT 1 FROM cpe_archives WHERE sn=${sn}`).length) return reject(reply,409,"CPE arquivada.");
    } catch {
      return reject(reply,503,"Validação indisponível. Comando não enviado.");
    }
    if (devices.length !== 1 || source !== db()) return reject(reply,409,"CPE ausente, duplicada ou conexão alterada.");
    const deviceId = String(devices[0]._id);
    return dispatch(request,reply,{ sn, deviceId, command, taskType: task.name },
      () => submitTask(request.nbiBase,deviceId,task,send));
  });
}
