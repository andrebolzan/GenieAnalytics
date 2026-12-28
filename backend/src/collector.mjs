import { sanitizeMongoValue } from "./mongo-sanitize.mjs";

function errorMessage(error) {
  return sanitizeMongoValue(error instanceof Error ? error.message : String(error));
}

export async function runInventoryCycle({
  prepare = async () => undefined,
  createCursor,
  getSerial,
  acceptSerial = () => true,
  collect,
  markMissing = async () => 0,
  cleanup = async () => {},
  log = { error() {}, warn() {} },
  now = () => new Date()
}) {
  const seenSerials = new Set();
  let scanned = 0, collected = 0, skipped = 0, failedCpes = 0, failureCount = 0;
  let cursorComplete = false, missingMarked = null, context, failure = null;
  try {
    context = await prepare();
    const cursor = await createCursor(context);
    for await (const rawDocument of cursor) {
      scanned++;
      const document = sanitizeMongoValue(rawDocument);
      const serial = sanitizeMongoValue(getSerial(document));
      if (typeof serial !== "string" || !serial.trim()) { skipped++; continue; }
      let accepted;
      try {
        accepted = await acceptSerial(serial, seenSerials, context, document);
      } catch (error) {
        failureCount++;
        log.warn({ sn: serial, error: errorMessage(error) }, "Não foi possível validar a CPE durante a coleta");
        continue;
      }
      if (!accepted) { skipped++; continue; }
      // A CPE permanece vista mesmo se uma gravação dela falhar.
      seenSerials.add(serial);
      try {
        await collect(document, serial, context);
        collected++;
      } catch (error) {
        failedCpes++;
        failureCount++;
        log.error({ sn: serial, error: errorMessage(error) }, "Falha ao coletar uma CPE; seguindo para o próximo equipamento");
      }
    }
    cursorComplete = true;
    missingMarked = await markMissing(seenSerials, context);
  } catch (error) {
    failure = errorMessage(error);
    failureCount++;
    log.error({ error: failure, scanned }, "Coleta interrompida antes de percorrer todo o inventário");
  } finally {
    try {
      await cleanup(context);
    } catch (error) {
      failureCount++;
      failure = failure || errorMessage(error);
      log.error({ error: errorMessage(error) }, "Falha na limpeza após a coleta");
    }
  }
  const complete = cursorComplete && failureCount === 0;
  return {
    scanned, collected, skipped, failedCpes, failureCount, cursorComplete, complete,
    completedAt: complete ? now().toISOString() : null, missingMarked, seenSerials, failure
  };
}
