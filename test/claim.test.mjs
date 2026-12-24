import test from "node:test"; import assert from "node:assert/strict";
import { quantities, readClaim, scoreClaim, validDays } from "../src/claim.js";
test("the day a forecast is valid for, not the day it was issued", () => {
  assert.deepEqual(validDays("The run issued at 00:00 UTC on 3 March 2026 put the low in Oulu at -8 °C for 4 March 2026."), ["2026-03-04"]);
  assert.deepEqual(validDays("Rain in Tartu on 2026-05-09, 3 mm as issued at 06:00 UTC on 8 May 2026, was that right?"), ["2026-05-09"]);
  assert.deepEqual(validDays("What was the high in Tartu on 2024-05-09 (asked 2026-05-20)?"), ["2024-05-09"]); });
test("figures are read with their kind and unit", () => {
  assert.deepEqual(quantities("a high of 61 °F, a low of 44 °F and 0.12 in of rain").map((x) => [x.k, x.v, x.u]), [["high", 61, "F"], ["low", 44, "F"], ["rain", 0.12, "in"]]);
  assert.deepEqual(quantities("the call of 9.5 C for the lowest temperature").map((x) => [x.k, x.v]), [["low", 9.5]]);
  assert.deepEqual(quantities("winds peaking at 30 km/h, within 2 °C"), [{ k: "wind", v: 30, u: "km/h" }]); });
const say = (q, o) => { const c = readClaim(q), r = scoreClaim(c, o || Object.fromEntries((c.obs || []).map((x) => [x.k, x.b])), "Tartu", ""); return [r.verdict, r.answer]; };
test("high and rain are scored together", () => {
  const q = "For 2026-05-09 in Tartu, the forecast was 15 C and 6 mm of rain. What was recorded, and was the forecast right?";
  assert.equal(say(q, { high: 14.2, low: 5, rain: 5.1 })[0], "verified"); assert.equal(say(q, { high: 19.9, low: 5, rain: 5.1 })[0], "partly verified"); assert.equal(say(q, { high: 19.9, low: 5, rain: 0 })[0], "not verified");
  assert.match(say(q, { high: 19.9, low: 5, rain: 0 })[1], /^No, the forecast did not verify \(tolerance taken: 2 °C\): in Tartu on 9 May 2026 the high was 19\.9 °C against 15 °C forecast, 4\.9 °C too cold; the precipitation was 0 mm against 6 mm forecast, 6 mm too much\.$/); });
test("the question's own tolerance and readings are used", () => {
  assert.equal(say("Did the 1 °C tolerance hold? The forecast for Tartu on 9 May 2026 called for a high of 15.0 °C.", { high: 16.4 })[0], "not verified");
  assert.equal(say("A rainfall of 8 mm was forecast for Tartu on 9 May 2026. Our contract allows 25% of the forecast or 1 mm, whichever is larger. Did it verify?", { rain: 6.2 })[0], "verified");
  assert.match(say("A forecast for 2026-05-09 in Tartu said a low of 2.0 °C. Was it a hit? Recorded values for 2026-05-09: min temperature -1.5 °C. Rule: a temperature holds within 2.0 °C.")[1], /the low was -1\.5 °C against 2 °C forecast, 3\.5 °C too warm\.$/); });
test("a snapshot is scored for the figure that was asked about", () => {
  const c = readClaim("Did the low verify within 1 °C in Tartu on 9 May 2026? FORECAST AS ISSUED Run initialized: 2026-05-08T00:00 UTC (lead 1 day) Valid 2026-05-09: high 15.1 C, low 4.4 C, rain 0.0 mm, max wind 11 km/h");
  assert.deepEqual([c.d, c.F.map((x) => x.k), c.tolC], ["2026-05-09", ["low"], 1]);
  assert.equal(readClaim("What was the high in Tartu on 9 May 2026?"), null); });
test("a stated wet-day limit judges rain as wet or dry, whatever the amounts", () => {
  const o = { high: 14.2, low: 7.9, rain: 9.4 }, rain = (q, x = o) => scoreClaim(readClaim(q), x, "Porto").parts.find((p) => p.k === "rain").ok;
  const q = (rule) => `Forecast for Porto on 3 November 2026: high 14 °C, low 8 °C, rain 2.5 mm. How did it verify (±2 °C, ${rule})?`;
  for (const rule of ["1 mm wet-day limit", "a rain day means 1 mm or more", "wet-day threshold of 1 mm", "wet means 1 mm or more", "rain counts if the wet/dry side of 1 mm is right"]) { assert.equal(rain(q(rule)), true, rule); assert.equal(rain(q(rule), { ...o, rain: 0.4 }), false, rule); }
  assert.equal(rain("Forecast for Porto on 3 November 2026: high 14 °C, low 8 °C, rain 2.5 mm. Did it verify within 2 °C?"), false);
});
