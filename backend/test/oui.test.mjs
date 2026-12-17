import test from "node:test";
import assert from "node:assert/strict";
import { createVendorLookup, lookupVendor } from "../src/oui.mjs";

const lookup = createVendorLookup([
  ["00ABCD", "L"], ["00ABCDE", "M"], ["00ABCDE12", "S"],
  ["02ABCD", "Local"], ["000000", "Zero"], ["01ABCD", "Grupo"],
]);

test("normaliza MAC e prioriza 36, 28 e 24 bits", () => {
  for (const mac of ["00:ab:cd:e1:23:45", "00-AB-CD-E1-23-45", "00ab.cde1.2345", " 00ABCDE12345 "]) {
    assert.equal(lookup(mac), "S");
  }
  assert.equal(lookup("00ABCDE13345"), "M");
  assert.equal(lookup("00ABCDF13345"), "L");
});

test("descarta inválidos, grupo, zero e prefixos ausentes", () => {
  for (const mac of [null, undefined, 123, "", "00ABCD", "00:AB-CD:E1:23:45", "00abcdzzzzzz", "000000000000", "FFFFFFFFFFFF", "01ABCDE12345", "00FFFFFF1234"]) {
    assert.equal(lookup(mac), "Desconhecido");
  }
  assert.equal(lookupVendor(null), "Desconhecido");
});

test("MAC local unicast não recebe fabricante por prefixo", () => {
  for (const nibble of "26AE") assert.equal(lookup("0" + nibble + "ABCDE12345"), "MAC local/privado");
});

test("lote sintético em memória", t => {
  const hosts = Array.from({ length: 256 }, (_, i) => "00ABCDE123" + i.toString(16).padStart(2, "0"));
  const start = performance.now();
  const vendors = hosts.map(lookup);
  t.diagnostic("256 consultas em ms = " + (performance.now() - start).toFixed(3));
  assert.ok(vendors.every(vendor => vendor === "S"));
});

test("índice aceita repetição idêntica e rejeita conflitos e dados incompletos", () => {
  const entry = ["00ABCD", " DEV "];
  const resolve = createVendorLookup([entry, ["00ABCD", "DEV"]]);
  assert.equal(resolve("00abcdef1234"), "DEV");
  assert.throws(() => createVendorLookup([entry, ["00ABCD", "Outro"]]), /conflitante/);
  for (const name of [undefined, null, " ", 42]) {
    assert.throws(() => createVendorLookup([["00ABCD", name]]), /ausente/);
  }
  for (const prefix of [undefined, "00ABCD12", "00ABCG", ""]) {
    assert.throws(() => createVendorLookup([[prefix, "DEV"]]), /inválido/);
  }
});
