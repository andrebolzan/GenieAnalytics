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

  let result;
  try { result = await response.json(); } catch { /* A recusa pode ser texto. */ }
  const taskId = typeof result?._id === "string" && result._id.trim() ? result._id : null;
  if (response.status === 202 && /^task faulted$/i.test(response.statusText.trim())) {
    return { status: "failed", accepted: true, taskId, error: "O GenieACS informou falha na execução da tarefa." };
  }
  if ([400, 401, 403, 404, 405, 422].includes(response.status)) {
    return { status: "failed", accepted: false, taskId, error: "O GenieACS recusou a solicitação." };
  }
  if (taskId && (response.status === 200 || response.status === 202)) {
    return { status: response.status === 200 ? "completed" : "queued", accepted: true, taskId };
  }
  return { ...unknown, taskId };
}
