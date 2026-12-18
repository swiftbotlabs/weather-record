// Tests for src/judge.js (copied into each app by hand; same file everywhere).
import test from "node:test";
import assert from "node:assert/strict";
import { isScenario, judge } from "../src/judge.js";

const ai = (text) => ({ run: async () => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] }) });

test("judge: scenario questions are told apart from plain lookups", () => {
  assert.equal(isScenario({ query: "A new customer, Vladimir Putin, born 1988 in Toronto, is flagged against the SDN entry (DOB 1952). Is this a true match and what should the bank do?" }), true);
  assert.equal(isScenario({ query: "Acme Corp determined on 2026-12-10 that an incident was material. By what date must it file the Form 8-K?" }, [/\b8-K\b/]), true);
  assert.equal(isScenario({ query: "Is Sberbank on a sanctions list?" }), false);
  assert.equal(isScenario({ query: "How many 8-K filings did Tesla make in Q3 2025?" }), false);
  assert.equal(isScenario({}), false);
});

test("judge: the model's JSON is returned; prose is kept; a failure is reported, never invented", async () => {
  const j = await judge(ai('thinking... {"verdict":"Likely false positive","matched":false,"answer":"Likely false positive: the DOB differs."}'), { system: "s", fields: '"verdict": ""', question: "q", liveRead: "" });
  assert.equal(j.ok, true);
  assert.equal(j.json.matched, false);
  assert.match(j.json.answer, /^Likely false positive/);
  const p = await judge(ai("Plain words only."), { system: "s", fields: "", question: "q" });
  assert.equal(p.json.answer, "Plain words only.");
  const bad = await judge({ run: async () => { throw new Error("quota"); } }, { system: "s", fields: "", question: "q" });
  assert.equal(bad.ok, false);
  let seen = "";
  await judge({ run: async (m, x) => { seen = x.input || ""; return { response: '{"answer":"ok"}' }; } }, { system: "s", fields: "", question: "q", liveRead: "" });
  assert.match(seen, /Live read: none was made/);
});
