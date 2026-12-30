import test from "node:test";
import assert from "node:assert/strict";
import { transitionLogin } from "../src/login-lifecycle.mjs";

test("login ausente mantém o último login conhecido", () => {
  assert.deepEqual(transitionLogin("A", null), { currentLogin: "A", change: null });
});

test("A para B para A gera duas mudanças", () => {
  let current = "A";
  const changes = [];
  for (const observed of ["B", "A"]) {
    const transition = transitionLogin(current, observed);
    if (transition.change) changes.push(transition.change);
    current = transition.currentLogin;
  }
  assert.deepEqual(changes, [{ from: "A", to: "B" }, { from: "B", to: "A" }]);
});
