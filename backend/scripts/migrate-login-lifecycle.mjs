import {
  closeHistoryStore,
  initHistoryStore,
  migrateLoginOnlyLifecycleHistory
} from "../src/history.mjs";

const backupReference = String(process.env.ANALYTICS_LIFECYCLE_BACKUP_REFERENCE || "").trim();
if (!backupReference) {
  throw new Error("Defina ANALYTICS_LIFECYCLE_BACKUP_REFERENCE após criar e verificar um backup do PostgreSQL.");
}

try {
  await initHistoryStore();
  const result = await migrateLoginOnlyLifecycleHistory(backupReference);
  console.log(JSON.stringify(result));
} finally {
  await closeHistoryStore();
}
