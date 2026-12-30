// Each explicit attempt has its own row. Never reuse an earlier attempt for a retry.
export async function migrateNbi(sql) {
  await sql.begin(async tx => {
    await tx`CREATE TABLE IF NOT EXISTS nbi_operations (
      id TEXT PRIMARY KEY, sn TEXT NOT NULL, device_id TEXT NOT NULL,
      command TEXT NOT NULL, task_type TEXT, username TEXT NOT NULL, role TEXT NOT NULL,
      profile TEXT NOT NULL, auth_source TEXT NOT NULL, target TEXT NOT NULL,
      requested_at TIMESTAMPTZ NOT NULL DEFAULT now(), sent_at TIMESTAMPTZ,
      task_id TEXT, fault_id TEXT, fault_code TEXT, http_status INTEGER, response TEXT,
      status TEXT NOT NULL CHECK(status IN ('requested','sent','queued','completed','failed','unknown','cancelled')),
      checked_at TIMESTAMPTZ, finished_at TIMESTAMPTZ, observation TEXT
    )`;
    await tx`CREATE INDEX IF NOT EXISTS nbi_history ON nbi_operations(sn,requested_at DESC)`;
    await tx`CREATE INDEX IF NOT EXISTS nbi_task ON nbi_operations(device_id,task_id)`;
    await tx`CREATE UNIQUE INDEX IF NOT EXISTS nbi_sending ON nbi_operations(device_id,target)
      WHERE status IN ('requested','sent')`;
    await tx`CREATE INDEX IF NOT EXISTS nbi_pending ON nbi_operations(checked_at NULLS FIRST)
      WHERE status IN ('queued','unknown') AND task_id IS NOT NULL`;
    await tx`INSERT INTO app_migrations(migration_key) VALUES ('nbi-operations-v1') ON CONFLICT DO NOTHING`;
  });
}

export async function recordOperation(sql, op, send) {
  const { id, sn, deviceId, command, taskType, username, role, profile, authSource,
    taskId = null, faultId = null, faultCode = null } = op;
  const target = taskId || faultId || command;
  // Both writes commit before any network I/O. No transaction spans a CWMP session.
  const inserted = await sql`INSERT INTO nbi_operations
    (id,sn,device_id,command,task_type,username,role,profile,auth_source,target,task_id,fault_id,fault_code,status)
    SELECT ${id},${sn},${deviceId},${command},${taskType},${username},${role},${profile},${authSource},
      ${target},${taskId},${faultId},${faultCode},'requested'
    WHERE NOT EXISTS (SELECT 1 FROM nbi_operations WHERE device_id=${deviceId} AND target=${target}
      AND command IN ('summon','reboot') AND status='queued')
    ON CONFLICT DO NOTHING RETURNING id`;
  if (!inserted.length) return { status: "failed", accepted: false, duplicate: true,
    error: "Operação repetida, em andamento ou já enfileirada. Confira o histórico." };
  await sql`UPDATE nbi_operations SET status='sent', sent_at=now() WHERE id=${id}`;
  let result;
  try {
    result = await send();
  } catch {
    result = { status: "unknown", accepted: null };
  }
  const status = result.status;
  const linked = result.taskId || taskId;
  const fault = faultId || (status === "failed" && result.accepted && linked ? deviceId + ":task_" + linked : null);
  // Only controlled summaries are persisted, never raw bodies, headers or exceptions.
  const response = {
    completed: command === "clear" ? "Limpeza aceita pela NBI" : "Execução confirmada pela NBI",
    queued: command === "retry" ? "Reprocessamento aceito, aguarda contato" : "Tarefa enfileirada pela NBI",
    failed: result.accepted ? "Falha de execução reportada pela NBI" : "Solicitação recusada",
    unknown: "Resposta inconclusiva. Verifique no GenieACS antes de repetir.",
    cancelled: "Cancelamento aceito pela NBI"
  }[status];
  try {
    await sql.begin(async tx => {
      await tx`UPDATE nbi_operations SET task_id=${linked}, fault_id=${fault}, http_status=${result.httpStatus ?? null},
        status=${status}, response=${response}, checked_at=now(),
        finished_at=CASE WHEN ${["completed","failed","cancelled"].includes(status)} THEN now() END
        WHERE id=${id}`;
      if (linked && (status === "cancelled" || (command === "clear" && status === "completed") || (command === "retry" && status === "queued"))) {
        const cancel = status === "cancelled";
        await tx`UPDATE nbi_operations SET status=${cancel ? "cancelled" : "failed"},
          observation=${cancel ? "Cancelamento registrado" : "Falha verificada antes de " + (command === "retry" ? "reprocessar" : "limpar")},
          checked_at=now(), finished_at=now(), fault_id=coalesce(${fault},fault_id), fault_code=coalesce(${faultCode},fault_code)
          WHERE device_id=${deviceId} AND task_id=${linked} AND id<>${id}
          AND command IN ('summon','reboot','retry') AND status IN ('queued','unknown')`;
      }
    });
  } catch {
    return { operationId: id, status: "unknown", accepted: null, taskId: linked,
      error: "Resultado indeterminado. Falha ao atualizar a auditoria. Não repita a ação." };
  }
  return { ...result, operationId: id, taskId: linked, message: response };
}

export async function operationHistory(sql, sn, page, pending) {
  const rows = await sql`SELECT id,device_id,command,task_type,username,role,profile,auth_source,requested_at,sent_at,
      task_id,fault_id,fault_code,http_status,response,status,checked_at,finished_at,observation,count(*) OVER()::int AS total,
      CASE WHEN command IN ('summon','reboot') OR EXISTS (
        SELECT 1 FROM nbi_operations creator WHERE creator.device_id=op.device_id AND creator.task_id=op.task_id
        AND creator.command IN ('summon','reboot')) THEN 'Analytics' ELSE 'Externa' END AS origin
    FROM nbi_operations op WHERE sn=${sn}
      AND (NOT ${pending} OR status IN ('requested','sent','queued','unknown'))
    ORDER BY requested_at DESC,id LIMIT 25 OFFSET ${(page-1)*25}`;
  return { items: rows, page, pages: Math.ceil((rows[0]?.total || 0)/25), total: rows[0]?.total || 0 };
}

export async function checkPending(sql, readBatch) {
  // Includes interrupted requests after restart. No transition dispatches a command.
  await sql`UPDATE nbi_operations SET status='unknown', checked_at=now(), observation='Envio interrompido ou sem resposta registrada'
    WHERE status IN ('requested','sent') AND requested_at < now()-interval '5 minutes'`;
  const pending = await sql`SELECT id,device_id,task_id,status FROM nbi_operations
    WHERE status IN ('queued','unknown') AND task_id IS NOT NULL AND command IN ('summon','reboot','retry')
    AND (checked_at IS NULL OR checked_at < now()-interval '2 minutes')
    AND (status='queued' OR requested_at > now()-interval '24 hours')
    ORDER BY checked_at NULLS FIRST LIMIT 50`;
  if (!pending.length) return;
  const { tasks, faults } = await readBatch(pending);
  await sql.begin(async tx => {
    for (const row of pending) {
      const faultId = row.device_id + ":task_" + row.task_id;
      const fault = faults.get(faultId);
      const present = tasks.get(row.task_id) === row.device_id;
      const status = fault ? "failed" : present ? "queued" : "unknown";
      const note = fault ? "Falha associada encontrada" : present ? "Tarefa ainda na fila" : "Tarefa ausente sem confirmação de execução";
      await tx`UPDATE nbi_operations SET checked_at=now(),status=${status},observation=${note},
        fault_id=coalesce(${fault ? faultId : null},fault_id),fault_code=coalesce(${fault?.code ?? null},fault_code),
        finished_at=CASE WHEN ${Boolean(fault)} THEN now() END
        WHERE id=${row.id} AND status=${row.status}`;
    }
  });
}
