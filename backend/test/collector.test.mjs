import test from "node:test";
import assert from "node:assert/strict";
import { runInventoryCycle } from "../src/collector.mjs";

const quietLog = { error() {}, warn() {} };

test("continua após falha de uma CPE e mantém seu serial no conjunto visto", async () => {
  const missingCalls = [];
  let cleanupCalls = 0;
  const result = await runInventoryCycle({
    createCursor: async () => [
      { sn: "A" }, { sn: "B" }, { sn: "C" }
    ],
    getSerial: row => row.sn,
    collect: async (_row, serial) => {
      if (serial === "B") throw new Error("falha de teste");
    },
    markMissing: async seen => { missingCalls.push([...seen]); return 0; },
    cleanup: async () => { cleanupCalls++; },
    log: quietLog
  });

  assert.deepEqual([...result.seenSerials], ["A", "B", "C"]);
  assert.deepEqual(missingCalls, [["A", "B", "C"]]);
  assert.equal(result.failedCpes, 1);
  assert.equal(result.collected, 2);
  assert.equal(result.complete, false);
  assert.equal(cleanupCalls, 1);
});

test("cursor interrompido não marca CPEs ausentes e ainda executa limpeza", async () => {
  let markedMissing = false;
  let cleaned = false;
  async function* cursor() {
    yield { sn: "A" };
    throw new Error("cursor interrompido");
  }

  const result = await runInventoryCycle({
    createCursor: async () => cursor(),
    getSerial: row => row.sn,
    collect: async () => {},
    markMissing: async () => { markedMissing = true; },
    cleanup: async () => { cleaned = true; },
    log: quietLog
  });

  assert.equal(result.cursorComplete, false);
  assert.equal(result.failureCount, 1);
  assert.equal(markedMissing, false);
  assert.equal(cleaned, true);
});

test("falha na preparação também executa limpeza", async () => {
  let cleaned = false;
  const result = await runInventoryCycle({
    prepare: async () => { throw new Error("falha no scan de serials"); },
    createCursor: async () => [],
    getSerial: row => row.sn,
    collect: async () => {},
    cleanup: async () => { cleaned = true; },
    log: quietLog
  });
  assert.equal(result.failureCount, 1);
  assert.equal(result.complete, false);
  assert.equal(cleaned, true);
});
