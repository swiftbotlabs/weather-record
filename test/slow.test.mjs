// What happens when the weather source is slow.
import test from "node:test"; import assert from "node:assert/strict";
import * as core from "../src/core.js";
const hang = (s) => new Promise((_, no) => { const t = setTimeout(no, 20000, new Error("late")); s.addEventListener("abort", () => { clearTimeout(t); no(Object.assign(new Error("aborted"), { name: "AbortError" })); }); });
test("a silent source is asked a second time, and that reply is used", async () => { let n = 0; const t = Date.now();
  const r = await core.getJson(async (_, o) => (++n === 1 ? hang(o.signal) : new Response('{"a":1}')), "https://api.example/x", 6000);
  assert.deepEqual([r.ok, r.json.a, n], [true, 1, 2]); assert.ok(Date.now() - t < 5000); });
test("a source that stays silent ends the read in time", async () => { const t = Date.now(); const r = await core.getJson(async (_, o) => hang(o.signal), "https://api.example/x", 5000); assert.equal(r.ok, false); assert.ok(Date.now() - t < 7000); });
