import { createHmac, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";

export const labels = {
  refreshObject: "Atualizar objeto", reboot: "Reiniciar CPE", factoryReset: "Restaurar padrão de fábrica",
  getParameterValues: "Consultar parâmetros", setParameterValues: "Alterar parâmetros",
  addObject: "Adicionar objeto", deleteObject: "Excluir objeto", download: "Baixar arquivo",
  provisions: "Executar provisionamento", getParameterNames: "Listar parâmetros",
  getParameterAttributes: "Consultar atributos", setParameterAttributes: "Alterar atributos"
};
const taskFields = { name: 1, timestamp: 1, device: 1, expiry: 1, objectName: 1,
  parameterNames: 1, parameterValues: 1 };
const faultFields = { timestamp: 1, code: 1, retries: 1, device: 1, channel: 1 };
const revisionKey = randomBytes(32);
const text = value => typeof value === "string" ? value.slice(0,200) : "";
const pathPattern = /^(Device|InternetGatewayDevice|VirtualParameters)(\.[a-zA-Z0-9_-]+)*\.?$/;
const sensitive = /password|secret|credential|passphrase|token|cookie|auth|key|username|login|ssid|pin|url|community|private|certificate/i;

export function safeParameters(task) {
  if (!task) return [];
  const entries = Array.isArray(task.parameterValues) ? task.parameterValues :
    Array.isArray(task.parameterNames) ? task.parameterNames : task.objectName != null ? [task.objectName] : [];
  return entries.slice(0,50).map(entry => {
    const [name,value] = Array.isArray(entry) ? entry : [entry];
    if (name === "" && task.name === "refreshObject") return "Todos os objetos";
    if (typeof name !== "string" || name.length > 200 || !pathPattern.test(name) || sensitive.test(name)) return "Parâmetro oculto";
    if (value === undefined) return name;
    const visible = /\.(Channel|Enable|AutoChannelEnable|TransmitPower|PeriodicInformInterval)$/.test(name)
      && ["boolean","number","string"].includes(typeof value) && /^(true|false|\d{1,6})$/.test(String(value));
    return name + " = " + (visible ? value : "oculto");
  });
}

export function faultCode(fault) {
  const code = String(fault?.code ?? "");
  return /^(?:[0-9]{3,5}|(?:cwmp|session|script|provision|request|response|channel|internal|timeout|invalid|too_many|resources|task|ext|rpc|connection|file|download|upload)(?:[._-][a-z0-9_]{1,32})?)$/i.test(code) ? code : null;
}

// Join by exact ACS identity. Fault IDs are device:channel, including device:task_<ObjectId>.
function pipeline(kind, query, match, page, limit) {
  const tasks = kind === "tasks";
  const stages = [{ $match: match }, { $project: tasks ? taskFields : faultFields }];
  if (["1","7","30"].includes(query.days)) stages.push({ $match: { timestamp: { $lt: new Date(Date.now()-Number(query.days)*86400000) } } });
  const joins = [
    { $set: { key: { $toString: "$_id" },
      deviceId: tasks ? "$device" : { $arrayElemAt: [{ $split: ["$_id",":"] },0] },
      link: tasks ? { $concat: ["$device",":task_", { $toString: "$_id" }] } :
        { $convert: { input: { $arrayElemAt: [{ $split: ["$_id",":task_"] },1] }, to: "objectId", onError: null, onNull: null } }
    } },
    { $lookup: { from: tasks ? "faults" : "tasks", localField: "link", foreignField: "_id",
      pipeline: [{ $project: tasks ? faultFields : taskFields }], as: "related" } },
    { $lookup: { from: "devices", localField: "deviceId", foreignField: "_id",
      pipeline: [{ $project: { _deviceId: 1 } }], as: "equipment" } },
    { $set: { identity: { $first: "$equipment._deviceId" },
      type: tasks ? "$name" : { $first: "$related.name" },
      failed: tasks ? { $gt: [{ $size: "$related" },0] } : true } }
  ];
  const search = String(query.search || "").trim().slice(0,80);
  const sorts = { serial: "identity._SerialNumber", manufacturer: "identity._Manufacturer", model: "identity._ProductClass", type: "type" };
  const sort = Object.hasOwn(sorts,query.sort) ? sorts[query.sort] : "timestamp";
  // In the default view only enrich the requested page, not every device in the queue.
  const early = sort === "timestamp" && !search && !query.type && !query.status;
  if (!early) stages.push(...joins);
  if (search) {
    const pattern = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), $options: "i" };
    const types = Object.keys(labels).filter(k => labels[k].toLowerCase().includes(search.toLowerCase()));
    const fields = ["key","deviceId","identity._SerialNumber","identity._Manufacturer","identity._ProductClass","type","code"];
    stages.push({ $match: { $or: [...fields.map(field => ({ [field]: pattern })), { type: { $in: types } }] } });
  }
  if (Object.hasOwn(labels,query.type)) stages.push({ $match: { type: String(query.type) } });
  if (tasks && query.status === "failed") stages.push({ $match: { failed: true } });
  if (tasks && query.status === "queued") stages.push({ $match: { failed: false, $or: [{ expiry: null },{ expiry: { $gt: new Date() } }] } });
  if (tasks && query.status === "expired") stages.push({ $match: { failed: false, expiry: { $lte: new Date() } } });
  stages.push({ $facet: { total: [{ $count: "count" }], items: [
    { $sort: { [sort]: query.order === "asc" ? 1 : -1, _id: 1 } }, { $skip: (page-1)*limit }, { $limit: limit }, ...(early ? joins : [])
  ] } });
  return stages;
}

export function publicEntry(kind, row) {
  const { key: id, deviceId, identity, related, equipment, link, ...main } = row;
  const tasks = kind === "tasks";
  const task = tasks ? main : related[0];
  const fault = tasks ? related[0] : main;
  const faultId = fault ? String(fault._id) : null;
  const channel = faultId?.slice(deviceId?.length + 1);
  const taskId = task ? String(task._id) : channel?.match(/^task_([a-f0-9]{24})$/)?.[1] || null;
  const sn = text(identity?._SerialNumber);
  const valid = sn && sn === identity?._SerialNumber && sn.length <= 160 && deviceId?.length <= 200 && typeof deviceId === "string" && /^[^:/\s]+$/.test(deviceId)
    && (!task || (task.device === deviceId && /^[a-f0-9]{24}$/.test(taskId)))
    && (!fault || ((!fault.device || fault.device === deviceId) && faultId.startsWith(deviceId + ":") && /^[^/\s]+$/.test(channel)
      && (!channel.startsWith("task_") || (taskId && channel === "task_" + taskId))));
  const type = Object.hasOwn(labels,task?.name) ? task.name : null;
  const revision = createHmac("sha256",revisionKey).update(JSON.stringify([kind,id,deviceId,sn,main,related])).digest("hex");
  const expired = task?.expiry && new Date(task.expiry).getTime() <= Date.now();
  return { id, deviceId: text(deviceId), sn, manufacturer: text(identity?._Manufacturer), model: text(identity?._ProductClass),
    type, title: type ? labels[type] : tasks ? "Outra tarefa" : "Falha do GenieACS",
    timestamp: main.timestamp || null, expiry: task?.expiry || null, parameters: task?.device === deviceId ? safeParameters(task) : [],
    taskId, faultId, faultCode: faultCode(fault), retries: Number.isInteger(fault?.retries) ? fault.retries : null,
    status: fault ? "failed" : expired ? "expired" : "queued", revision,
    action: !valid ? null : !tasks ? "clear" : expired ? null : fault ? "retry" : "cancel" };
}

export async function listNbi(db, sql, kind, query, writable) {
  const page = Math.max(1,Math.min(10000,parseInt(query.page) || 1));
  const limit = Math.max(1,Math.min(50,parseInt(query.limit) || 25));
  const match = {};
  if (query.sn) {
    const devices = await db.collection("devices").find({ "_deviceId._SerialNumber": String(query.sn) },
      { projection: { _id: 1 }, maxTimeMS: 5000 }).limit(2).toArray();
    const device = devices.length === 1 ? devices[0]._id : null;
    if (!device) return { items: [], total: 0, pages: 0, page, writable: false, labels };
    if (kind === "tasks") match.device = device;
    else match._id = { $gte: device + ":", $lt: device + ";" };
  }
  const [result] = await db.collection(kind).aggregate(pipeline(kind,query,match,page,limit), { maxTimeMS: 10000 }).toArray();
  const items = result.items.map(row => publicEntry(kind,row));
  const ids = items.map(item => item.taskId).filter(Boolean);
  const creators = ids.length ? await sql`SELECT device_id,task_id,username,id FROM nbi_operations
    WHERE command IN ('summon','reboot') AND task_id IN (SELECT jsonb_array_elements_text(${sql.json(ids)}::jsonb))` : [];
  for (const item of items) {
    const owner = creators.find(r => r.task_id === item.taskId && r.device_id === item.deviceId);
    item.origin = owner ? "Analytics" : "Externa";
    item.username = owner?.username || null;
    item.operationId = owner?.id || null;
    if (!writable) item.action = null;
  }
  const total = result.total[0]?.count || 0;
  return { items, total, pages: Math.ceil(total/limit), page, limit, labels, writable };
}

export async function revalidate(db, sql, command, target) {
  const kind = command === "clear" ? "faults" : "tasks";
  const match = { _id: kind === "tasks" ? new ObjectId(target.id) : target.id };
  const [result] = await db.collection(kind).aggregate(pipeline(kind,{},match,1,1), { maxTimeMS: 5000 }).toArray();
  if (!result.items.length) return null;
  const item = publicEntry(kind,result.items[0]);
  if (item.action !== command || item.revision !== target.revision) return null;
  const count = await db.collection("devices").countDocuments({ "_deviceId._SerialNumber": item.sn }, { limit: 2, maxTimeMS: 5000 });
  if (count !== 1 || (await sql`SELECT 1 FROM cpe_archives WHERE sn=${item.sn}`).length) return null;
  return item;
}

export async function readPending(db, pending) {
  const ids = pending.map(row => new ObjectId(row.task_id));
  const keys = pending.map(row => row.device_id + ":task_" + row.task_id);
  const [tasks,faults] = await Promise.all([
    db.collection("tasks").find({ _id: { $in: ids } }, { projection: { device: 1 }, maxTimeMS: 5000 }).toArray(),
    db.collection("faults").find({ _id: { $in: keys } }, { projection: { code: 1 }, maxTimeMS: 5000 }).toArray()
  ]);
  return { tasks: new Map(tasks.map(t => [String(t._id), t.device])),
    faults: new Map(faults.map(f => [f._id, { code: faultCode(f) }])) };
}
