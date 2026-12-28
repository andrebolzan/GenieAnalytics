import { sanitizeMongoValue } from "./mongo-sanitize.mjs";

// Only counts leave this module through the diagnostic endpoint.
const summaries = new WeakMap();

export async function scanSerials(db, log) {
  const start = performance.now();
  const rows = db.collection("devices").find({}, {
    projection: { _id: 0, "_deviceId._SerialNumber": 1 },
    maxTimeMS: 30000, batchSize: 1000
  });
  const seen = new Set(), duplicates = new Set();
  let missing = 0, affected = 0;
  for await (const row of rows) {
    const sn = sanitizeMongoValue(row._deviceId?._SerialNumber);
    if (typeof sn !== "string" || !sn.trim()) missing++;
    else if (!seen.has(sn)) seen.add(sn);
    else {
      affected += duplicates.has(sn) ? 1 : 2;
      duplicates.add(sn);
    }
  }
  const summary = { missing, groups: duplicates.size, affected };
  log.info({ durationMs: Math.round(performance.now() - start), ...summary }, "Diagnóstico de SN do inventário");
  summaries.set(db, { summary, expires: Date.now() + 300000 });
  return { summary, duplicates };
}

const pending = new WeakMap();
export function serialSummary(db, log) {
  const cached = summaries.get(db);
  if (cached?.expires > Date.now()) return cached.summary;
  if (!pending.has(db)) {
    pending.set(db, scanSerials(db, log).then(result => result.summary).finally(() => pending.delete(db)));
  }
  return pending.get(db);
}
