// A model that says the opposite of the record is marked, and both sentences are in the reply.
import test from "node:test"; import assert from "node:assert/strict"; import { flagOpposite, side } from "../src/opposes.js";
test("an opposite yes or no is marked; agreement, or no verdict on one side, is not", () => {
  const f = (record_answer, answer) => flagOpposite({ record_answer, answer, confidence: 0.9 });
  const x = f("No. The record says no.", "Yes, it is fine."); assert.equal(x.contradicts_record, true); assert.equal(x.confidence, 0.5); assert.match(x.note, /opposite/); assert.equal(x.answer, "Yes, it is fine."); assert.equal(x.record_answer, "No. The record says no.");
  for (const [r, a] of [["Yes. A", "Yes, B"], ["Twelve filings were found.", "No, it was late."], ["No. A", "The deadline was missed."]]) assert.equal(f(r, a).contradicts_record, undefined);
  assert.equal(side("Not accurate"), -1); assert.equal(side("Normal weather"), 0); assert.equal(side("Nothing found"), 0); });
