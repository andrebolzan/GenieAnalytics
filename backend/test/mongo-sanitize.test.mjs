import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeMongoValue } from "../src/mongo-sanitize.mjs";

test("remove NUL de strings aninhadas sem alterar outros valores", () => {
  const input = {
    login: "cliente\u0000-1",
    wifi: [{ ssid: "rede\u0000teste", rssi: -62 }],
    observedAt: new Date("2026-01-01T00:00:00Z")
  };
  const result = sanitizeMongoValue(input);
  assert.equal(result.login, "cliente-1");
  assert.equal(result.wifi[0].ssid, "redeteste");
  assert.equal(result.wifi[0].rssi, -62);
  assert.equal(result.observedAt, input.observedAt);
});
