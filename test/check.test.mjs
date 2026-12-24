import { test } from "node:test";
import assert from "node:assert/strict";
import { placesIn, readCheck, scoreCheck } from "../src/check.js";
import { check } from "../src/core.js";

const day = (high, low, rain) => ({ high, low, rain });

test("one forecast high within a tolerance", () => {
  const c = readCheck("A forecast issued the day before gave a high of 24.1 °C for Lodz, Poland on 2026-07-14. Did it verify within 1.5 °C?");
  assert.equal(c.kind, "single"); assert.equal(c.f, 24.1); assert.equal(c.tol, 1.5);
  assert.match(scoreCheck(c, { "2026-07-14": day(26.4, 15, 0) }).answer, /^No, it missed: the high was 26\.4 °C, so 24\.1 °C was 2\.3 °C too cold/);
  assert.match(scoreCheck(c, { "2026-07-14": day(23, 15, 0) }).answer, /^Yes, it verified/);
});
test("a run of days: hits, misses, bias", () => {
  const t = "Mon 4 May 14.0; Tue 5 May 17.5; Wed 6 May 13.0", obs = { "2026-05-04": day(14.6, 5, 0), "2026-05-05": day(13.3, 5, 0), "2026-05-06": day(12.7, 5, 0) };
  const a = readCheck(`Highs forecast for Lodz, Poland in 2026 (°C): ${t}. Which days verified within 1 °C?`);
  assert.equal(scoreCheck(a, obs).answer, "2 of 3 verified: Mon 4 May, Wed 6 May. Missed: Tue 5 May (+4.2 °C).");
  const b = readCheck(`Bias check, Lodz, 2026: high forecasts in °C were ${t}. Give the mean error and the worst day.`);
  assert.equal(scoreCheck(b, obs).answer, "Tue 5 May was worst (+4.2 °C). Mean error +1.3 °C, so the run was too warm.");
});
test("high, low and rain scored one by one", () => {
  const c = readCheck("Which parts came true? rain 0.0 mm, high 17.2 °C, low 9.0 °C, for Lodz on 8 May 2026. Allow 2 °C on temperatures; wet means 1 mm or more.");
  assert.equal(scoreCheck(c, { "2026-05-08": day(16.6, 4.3, 0.2) }).answer, "High passed (16.6 °C observed), low failed (4.3 °C observed), rain passed (0.2 mm observed).");
});
test("frost, rain calls and two lead times", () => {
  const f = readCheck("Frost check for Lodz, Poland: the low on January 9, 2026 was forecast at 1.0 °C. Did it freeze?");
  assert.match(scoreCheck(f, { "2026-01-09": day(2, -0.6, 0) }).answer, /^Yes, it froze: .*no-freeze forecast .* wrong/);
  const r = readCheck("Did it rain in Lodz, Poland on 9 January 2026? The outlook said about 6.2 mm; we count 1 mm as rain.");
  assert.match(scoreCheck(r, { "2026-01-09": day(2, 0, 0.1) }).answer, /^False alarm/);
  const l = readCheck("Two forecasts for the high in Boise, United States on 2026-05-09: 21.0 °C issued three days ahead and 17.5 °C issued one day ahead. Which was closer?");
  assert.equal(l.el, "high");
  assert.match(scoreCheck(l, { "2026-05-09": day(18.1, 6, 0) }).answer, /^The one-day forecast\. The high was 18\.1 °C/);
});
test("Fahrenheit is kept as asked", () => {
  const c = readCheck("The forecast high for Austin, TX on July 6, 2026 was 98 °F. Was it right within 3 °F?");
  assert.equal(c.unit, "F");
  assert.match(scoreCheck(c, { "2026-07-06": day(103.2, 77, 0) }).answer, /103\.2 °F/);
});
test("what it cannot read is left alone", () => {
  for (const q of ["What was the weather in Lodz on 2026-07-06?", "Should I water the lawn in Lodz?", "", "Rain of 0.5 inches was forecast for Austin on 2026-07-06, was that right?"]) assert.equal(readCheck(q), null);
});
test("places come out of the question", () => {
  assert.equal(placesIn("Bias check, Valparaiso, Chile, 2026: lows were 5")[0], "Valparaiso, Chile");
  assert.equal(placesIn("Highs forecast for Moncton (CA) in 2026")[0], "Moncton, Canada");
  assert.equal(placesIn("Did it rain in Rio de Contas, Brazil on 2 May 2026?")[0], "Rio de Contas, Brazil");
});
test("the record is asked for by name (ERA5) and a missing day gives no score", async () => {
  const urls = []; const f = (nul) => async (u) => { urls.push(String(u)); const j = /geocoding/.test(u) ? { results: [{ name: "Lodz", country: "Poland", latitude: 51.8, longitude: 19.5, timezone: "Europe/Warsaw" }] } : { daily: { time: ["2026-07-14"], temperature_2m_max: [nul ? null : 26.4], temperature_2m_min: [15], precipitation_sum: [0] } }; return new Response(JSON.stringify(j)); };
  const q = { query: "A forecast gave a high of 24.1 °C for Lodz, Poland on 2026-07-14. Did it verify against the ERA5 reanalysis within 1.5 °C?" }, now = Date.parse("2026-12-01T00:00:00Z");
  const o = await check(f(false), q, now); assert.equal(o.verdict, "not verified"); assert.ok(urls.some((u) => /archive-api.*models=era5/.test(u)));
  assert.equal((await check(f(true), q, now)).status, "error");
});
