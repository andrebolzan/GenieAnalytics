// Executar em processo separado com node --expose-gc. Sem dados de clientes.
import assert from "node:assert/strict";
import { createVendorLookup } from "../src/oui.mjs";

function heap() {
  global.gc();
  return process.memoryUsage().heapUsed;
}

function fixture() {
  return Array.from({ length: 60000 }, (_, i) => {
    const prefix = "00" + i.toString(16).padStart(4, "0").toUpperCase();
    return [prefix.padEnd([6, 7, 9][i % 3], "A"), "Organização sintética " + i];
  });
}

const json = Buffer.from(JSON.stringify(fixture()));
const baseline = heap();
const start = performance.now();
const lookup = createVendorLookup(JSON.parse(json));
const elapsed = performance.now() - start;
const retained = heap() - baseline;
for (const [prefix, vendor] of JSON.parse(json)) {
  assert.equal(lookup(prefix.padEnd(12, "1")), vendor);
}
console.log({ node: process.version, parseAndIndexMs: elapsed, retainedHeapBytes: retained });
