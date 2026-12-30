import test from "node:test";
import assert from "node:assert/strict";
import { canSendTask } from "../src/action-policy.mjs";

test("NBI exige PRD e admin ou Redes, inclusive se QA receber URL por engano", () => {
  for (const [role, profile, expected] of [
    ["admin", "gerencia", true], ["viewer", "redes", true],
    ["viewer", "gerencia", false], ["viewer", "atendimento", false],
    ["viewer", undefined, false], [undefined, "redes", false]
  ]) {
    assert.equal(canSendTask("production", "configured", role, profile), expected);
    assert.equal(canSendTask("production", "", role, profile), false);
    assert.equal(canSendTask("qa", "configured", role, profile), false);
  }
});
