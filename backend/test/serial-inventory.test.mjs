import test from "node:test";
import assert from "node:assert/strict";
import { scanSerials, serialSummary } from "../src/serial-inventory.mjs";
import { eligibleSerial } from "../src/uptime.mjs";

const log = { info() {} };
function fixture(values) {
  return {
    scans: 0,
    collection(name) {
      assert.equal(name, "devices");
      return { find: (_, options) => {
        this.scans++;
        assert.deepEqual(options.projection, { _id: 0, "_deviceId._SerialNumber": 1 });
        return values.map(sn => sn === undefined ? {} : {
          _deviceId: { _SerialNumber: sn }, _id: "internal", token: "secret", PPPoE: { Password: "secret" }
        });
      } };
    }
  };
}

for (const [name, values, missing, groups, affected, accepted] of [
  ["vazio", [], 0, 0, 0, []],
  ["limpo", ["A", "B"], 0, 0, 0, ["A", "B"]],
  ["ausentes", [undefined, null, "", "  ", 12, "A"], 5, 0, 0, ["A"]],
  ["um par", ["A", "A"], 0, 1, 2, []],
  ["par e trio", ["A", "B", "C", "B", "A", "B", null], 1, 2, 5, ["C"]]
]) {
  test(name, async () => {
    const db = fixture(values);
    const { summary, duplicates } = await scanSerials(db, log);
    assert.deepEqual(summary, { missing, groups, affected });
    const seen = new Set();
    assert.deepEqual(values.filter(sn => eligibleSerial(sn, duplicates, seen)), accepted);
    assert.deepEqual(await serialSummary(db, log), summary);
    assert.equal(db.scans, 1);
  });
}

test("somente contagens, consulta simultânea compartilhada e cache isolado por banco", async () => {
  const db = fixture(["sensitive", "sensitive"]);
  const results = await Promise.all([serialSummary(db, log), serialSummary(db, log)]);
  for (const result of results) assert.deepEqual(result, { missing: 0, groups: 1, affected: 2 });
  assert.equal(db.scans, 1);
  assert.equal((await serialSummary(fixture([]), log)).groups, 0);
});
