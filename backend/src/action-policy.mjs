// Both the detail response and the POST route use this decision.
export function canSendTask(mode, nbi, role, profile) {
  return mode === "production" && Boolean(nbi) &&
    (role === "admin" || (role === "viewer" && profile === "redes"));
}

export function taskFor(action) {
  if (action === "summon") return { name: "refreshObject", objectName: "" };
  if (action === "reboot") return { name: "reboot" };
  return null;
}

// O parâmetro timeout da NBI limita o início da sessão. Antes da resposta
// ainda pode haver espera pelo lock (30 s) e pelo fim da sessão (120 s).
const requestTimeoutMs = 180_000;

export async function submitTask(base, deviceId, task, send = fetch) {
  const endpoint = new URL("/devices/" + encodeURIComponent(deviceId) + "/tasks", base);
  endpoint.search = "timeout=10000&connection_request";
  const unknown = { status: "unknown", accepted: null, taskId: null,
    error: "Resultado indeterminado. Confira a tarefa no GenieACS antes de repetir a ação." };
  let response;
  try {
    response = await send(endpoint, {
      method: "POST", redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(task), signal: AbortSignal.timeout(requestTimeoutMs)
    });
  } catch {
    // Uma interrupção depois do envio não informa se a tarefa foi criada.
    return unknown;
  }

  const httpStatus = response.status;
  let result;
  try { result = await response.json(); } catch { /* A recusa pode ser texto. */ }
  const taskId = typeof result?._id === "string" && /^[0-9a-f]{24}$/.test(result._id) ? result._id : null;
  if (response.status === 202 && /^task faulted$/i.test(response.statusText.trim())) {
    return { httpStatus, status: "failed", accepted: true, taskId, error: "O GenieACS informou falha na execução da tarefa." };
  }
  if ([400, 401, 403, 404, 405, 422].includes(response.status)) {
    return { httpStatus, status: "failed", accepted: false, taskId, error: "O GenieACS recusou a solicitação." };
  }
  if (taskId && (response.status === 200 || response.status === 202)) {
    return { httpStatus, status: response.status === 200 ? "completed" : "queued", accepted: true, taskId };
  }
  return { ...unknown, httpStatus, taskId };
}

export async function manageTask(base, command, id, send = fetch) {
  const fault = command === "clear";
  const retry = command === "retry";
  if (!["cancel","retry","clear"].includes(command) ||
      !(fault ? /^[^:/\s]+:[^/\s]+$/ : /^[a-f0-9]{24}$/).test(id)) {
    throw new Error("Destino NBI inválido");
  }
  const path = (fault ? "/faults/" : "/tasks/") + encodeURIComponent(id) + (retry ? "/retry" : "");
  const unknown = { status: "unknown", accepted: null };
  try {
    const response = await send(new URL(path, base), {
      method: retry ? "POST" : "DELETE", redirect: "error", signal: AbortSignal.timeout(8000)
    });
    const httpStatus = response.status;
    await response.body?.cancel();
    if (httpStatus === 200) {
      return { httpStatus, status: retry ? "queued" : fault ? "completed" : "cancelled", accepted: true };
    }
    if ([400,401,403,404,405,422].includes(httpStatus)) return { httpStatus, status: "failed", accepted: false };
    return { ...unknown, httpStatus };
  } catch {
    return unknown;
  }
}
